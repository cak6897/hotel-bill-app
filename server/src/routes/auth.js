import { Router } from 'express';
import crypto from 'node:crypto';
import { query, audit, withTransaction } from '../db.js';
import { signToken, signCustomerToken, requireAuth } from '../auth.js';

const router = Router();

async function recordAuthAttempt(client, scope, windowText = '15 minutes') {
  await client.query(
    'INSERT INTO auth_attempts (scope, attempted_at) VALUES ($1, now())',
    [scope]
  );
  await client.query(
    "DELETE FROM auth_attempts WHERE attempted_at < now() - interval '24 hours'"
  );
  const count = await client.query(
    `SELECT COUNT(*)::int AS count FROM auth_attempts
     WHERE scope = $1 AND attempted_at >= now() - interval '${windowText}'`,
    [scope]
  );
  return count.rows[0].count;
}

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(String(pin), salt, 210000, 32, 'sha256').toString('hex');
  return `pbkdf2$210000$${salt}$${hash}`;
}

function verifyPin(pin, stored) {
  if (typeof stored !== 'string') return false;
  if (stored.startsWith('pbkdf2$')) {
    const [, iterationsText, salt, expected] = stored.split('$');
    const iterations = Number(iterationsText);
    if (!salt || !expected || !Number.isInteger(iterations)) return false;
    const actual = crypto.pbkdf2Sync(String(pin), salt, iterations, 32, 'sha256');
    const expectedBuffer = Buffer.from(expected, 'hex');
    return expectedBuffer.length === actual.length &&
      crypto.timingSafeEqual(expectedBuffer, actual);
  }
  const legacy = crypto.createHash('sha256')
    .update(String(pin) + (process.env.JWT_SECRET || '')).digest('hex');
  const actual = Buffer.from(legacy);
  const expected = Buffer.from(stored);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

// Customer: OTP verification creates or reopens a customer session.
router.post('/customer/otp/request', async (req, res) => {
  const phone = String(req.body.phone || '').replace(/\D/g, '');
  if (!/^(\+?91)?[6-9]\d{9}$/.test(phone)) return res.status(400).json({ error: 'invalid phone' });
  const normalized = phone.slice(-10);

  const code = String(crypto.randomInt(100000, 999999));
  const hash = crypto.createHash('sha256').update(code + (process.env.JWT_SECRET || '')).digest('hex');
  const limited = await withTransaction(async (client) => {
    const existing = await client.query(
      'SELECT requested_at FROM otp_codes WHERE phone = $1 FOR UPDATE',
      [normalized]
    );
    if (existing.rows[0]?.requested_at &&
        new Date(existing.rows[0].requested_at).getTime() > Date.now() - 60000) {
      return true;
    }
    const attempts = await recordAuthAttempt(client, `otp:${normalized}`, '24 hours');
    if (attempts > 5) return true;
    await client.query(
      `INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, requested_at)
       VALUES ($1,$2, now() + interval '5 minutes', 0, now())
       ON CONFLICT (phone) DO UPDATE SET code_hash = $2,
         expires_at = now() + interval '5 minutes', attempts = 0, requested_at = now()`,
      [normalized, hash]
    );
    return false;
  });
  if (limited) return res.status(429).json({ error: 'too many OTP requests' });
  await sendSms(normalized, `${code} is your verification code. Never share it.`);
  return res.json({ otp_required: true });
});

router.post('/customer/otp/verify', async (req, res) => {
  const phone = String(req.body.phone || '').replace(/\D/g, '').slice(-10);
  const code = String(req.body.code || '');
  const result = await withTransaction(async (client) => {
    const row = await client.query(
      'SELECT code_hash, expires_at, attempts FROM otp_codes WHERE phone = $1 FOR UPDATE',
      [phone]
    );
    const otp = row.rows[0];
    if (!otp || otp.attempts >= 5) {
      return { status: otp ? 429 : 401, body: { error: otp ? 'too many attempts' : 'invalid otp' } };
    }
    const hash = crypto.createHash('sha256')
      .update(code + (process.env.JWT_SECRET || '')).digest('hex');
    const expected = Buffer.from(otp.code_hash, 'hex');
    const actual = Buffer.from(hash, 'hex');
    const codeValid = expected.length === actual.length &&
      crypto.timingSafeEqual(expected, actual);
    if (!codeValid || new Date(otp.expires_at) < new Date()) {
      await client.query(
        'UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1',
        [phone]
      );
      return { status: 401, body: { error: 'invalid otp' } };
    }
    const cust = await client.query(
      `INSERT INTO customers (phone, verified_at) VALUES ($1, now())
       ON CONFLICT (phone) DO UPDATE SET verified_at = now() RETURNING id`,
      [phone]
    );
    await client.query('DELETE FROM otp_codes WHERE phone = $1', [phone]);
    return { status: 200, body: { customerId: cust.rows[0].id } };
  });
  if (result.status !== 200) return res.status(result.status).json(result.body);
  await audit('customer', result.body.customerId, 'verified', 'customer', result.body.customerId);
  const token = signCustomerToken(result.body.customerId);
  return res.json({ token, customerId: result.body.customerId });
});

// Silent re-auth: a still-valid customer token is exchanged for a fresh one
// (sliding window). An expired or invalid token falls back to the OTP flow.
router.post('/customer/refresh', requireAuth(['customer']), async (req, res) => {
  await audit('customer', req.auth.customerId, 'token_refresh', 'customer', req.auth.customerId);
  return res.json({ token: signCustomerToken(req.auth.customerId), customerId: req.auth.customerId });
});

// Staff login: hotel code + staff PIN. Role is embedded in the JWT.
router.post('/staff/login', async (req, res) => {
  const { hotelCode, staffId, pin } = req.body;
  const key = `${req.ip}:${String(staffId || '')}`;
  const attempts = await withTransaction(async (client) =>
    recordAuthAttempt(client, `staff:${key}`, '15 minutes')
  );
  if (attempts > 5) return res.status(429).json({ error: 'too many login attempts' });

  const hotel = await query('SELECT id FROM hotels WHERE api_key = $1', [String(hotelCode || '')]);
  if (!hotel.rows[0]) return res.status(401).json({ error: 'invalid hotel code' });
  const staff = await query(
    'SELECT id, role, hotel_id FROM staff WHERE id = $1 AND hotel_id = $2 AND active = true',
    [Number(staffId), hotel.rows[0].id]
  );
  if (!staff.rows[0]) return res.status(401).json({ error: 'invalid staff' });
  const pinRow = await query('SELECT pin_hash FROM staff WHERE id = $1', [staff.rows[0].id]);
  const ok = verifyPin(pin, pinRow.rows[0].pin_hash);
  if (!ok) return res.status(401).json({ error: 'invalid pin' });
  if (!String(pinRow.rows[0].pin_hash).startsWith('pbkdf2$')) {
    await query('UPDATE staff SET pin_hash = $1 WHERE id = $2',
      [hashPin(pin), staff.rows[0].id]);
  }
  await query('DELETE FROM auth_attempts WHERE scope = $1', [`staff:${key}`]);
  await audit('staff', staff.rows[0].id, 'login', 'hotel', hotel.rows[0].id);
  const token = signToken({ role: staff.rows[0].role, staffId: staff.rows[0].id, hotelId: staff.rows[0].hotel_id });
  return res.json({ token, role: staff.rows[0].role, hotelId: staff.rows[0].hotel_id });
});

// Demo/dev seeding: creates a hotel, staff and menu. Remove in production.
router.post('/dev/seed', async (_req, res) => {
  if (process.env.NODE_ENV === 'production' || process.env.DEV_SEED_ENABLED !== 'true') {
    return res.status(404).json({ error: 'not found' });
  }
  const apiKey = crypto.randomBytes(4).toString('hex');
  const h = await query('INSERT INTO hotels (name, gstin, city, api_key) VALUES ($1,$2,$3,$4) RETURNING id',
    ['Demo Hotel', '08ABCDE1234F1Z5', 'Jaipur', apiKey]);
  const hotelId = h.rows[0].id;
  const pinHash = hashPin('1234');
  const s = await query('INSERT INTO staff (hotel_id, name, pin_hash, role) VALUES ($1,$2,$3,$4) RETURNING id',
    [hotelId, 'Ramesh', pinHash, 'waiter']);
  const c = await query('INSERT INTO staff (hotel_id, name, pin_hash, role) VALUES ($1,$2,$3,$4) RETURNING id',
    [hotelId, 'Chef Suresh', pinHash, 'chef']);
  const items = [
    ['Masala Chai', 3000, 500, '2101', 'Beverages'],
    ['Masala Dosa', 12000, 500, '1905', 'Breakfast'],
    ['Idli Sambar', 6000, 500, '1905', 'Breakfast'],
    ['Paneer Butter Masala', 28000, 500, '2106', 'Lunch'],
    ['Butter Naan', 4500, 500, '1905', 'Lunch'],
    ['Veg Thali', 22000, 500, '2106', 'Dinner']
  ];
  for (const [name, price, gst, hsn, category] of items) {
    await query('INSERT INTO menu_items (hotel_id, name, price_paise, gst_rate_bp, hsn_sac, category) VALUES ($1,$2,$3,$4,$5,$6)',
      [hotelId, name, price, gst, hsn, category]);
  }
  await audit('system', null, 'seed', 'hotel', hotelId);
  res.json({ hotelId, hotelCode: apiKey, staffId: s.rows[0].id, chefId: c.rows[0].id, demoPin: '1234' });
});

async function sendSms(phone, text) {
  const url = process.env.SMS_PROVIDER_URL;
  if (!url) {
    if (process.env.NODE_ENV === 'production') throw new Error('SMS provider is not configured');
    console.log(`[sms:dev] ${phone}: OTP sent by development provider`);
    return;
  }
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Key ${process.env.SMS_PROVIDER_KEY}` },
    body: JSON.stringify({ phone, text })
  });
  if (!response.ok) throw new Error(`SMS provider returned ${response.status}`);
}

export { router as authRouter, requireAuth };
