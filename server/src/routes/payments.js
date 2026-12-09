import { Router } from 'express';
import crypto from 'node:crypto';
import { query, audit } from '../db.js';
import { requireAuth } from '../auth.js';
import { loadOrderState, markOrderPaid } from './orders.js';
import { broadcast } from '../ws.js';

const router = Router();

// DEFAULT PATH: direct payment to the hotel's own UPI QR. Money never touches
// the vendor. Returns the hotel's UPI intent URI for the customer's scanner.
router.get('/:orderId/upi', requireAuth(['owner', 'manager', 'waiter', 'cashier', 'customer']), async (req, res) => {
  const orderId = Number(req.params.orderId);
  const state = await loadOrderState(orderId);
  if (!state) return res.status(404).json({ error: 'order not found' });

  const hotel = await query('SELECT name, upi_id FROM hotels WHERE id = $1',
    [(await query('SELECT hotel_id FROM orders WHERE id = $1', [orderId])).rows[0].hotel_id]);
  const upiId = hotel.rows[0].upi_id;
  if (!upiId) return res.json({ upi_available: false });

  const rupees = (state.total_paise / 100).toFixed(2);
  const intent = `upi://pay?pa=${encodeURIComponent(upiId)}` +
    `&pn=${encodeURIComponent(hotel.rows[0].name)}` +
    `&am=${rupees}&cu=INR&tn=${encodeURIComponent('Order ' + orderId)}`;
  res.json({ upi_available: true, upi_id: upiId, upi_intent: intent, total_paise: state.total_paise });
});

// Staff confirms money arrived directly at the hotel. Two options:
//   provider "upi"  -> guest paid on the hotel's own UPI QR (default)
//   provider "cash" -> guest handed cash at the counter
router.post('/:orderId/pay-direct', requireAuth(['owner', 'manager', 'cashier']), async (req, res) => {
  const orderId = Number(req.params.orderId);
  const state = await loadOrderState(orderId);
  if (!state) return res.status(404).json({ error: 'order not found' });
  if (state.status !== 'BILLED') return res.status(409).json({ error: 'bill not raised' });

  const provider = String(req.body.provider || 'upi').toLowerCase();
  if (!['upi', 'cash'].includes(provider)) {
    return res.status(400).json({ error: 'provider must be "upi" or "cash"' });
  }
  const ref = String(req.body.utr || '').trim() || null;   // optional UPI reference
  res.json(await markOrderPaid(
    orderId, provider === 'upi' ? 'upi_direct' : 'cash', ref, provider, 'staff', req.auth.staffId));
});

// ALTERNATE PATH: Razorpay (vendor gateway). Create a Razorpay order; amount
// = server-computed total.
router.post('/:orderId/create', requireAuth(['owner', 'manager', 'waiter', 'cashier', 'customer']), async (req, res) => {
  const orderId = Number(req.params.orderId);
  const state = await loadOrderState(orderId);
  if (!state) return res.status(404).json({ error: 'order not found' });
  if (state.status !== 'BILLED') return res.status(409).json({ error: 'bill not raised' });

  const existing = await query(
    `SELECT provider_ref, status FROM payments WHERE order_id = $1 AND status = 'CREATED' ORDER BY id DESC LIMIT 1`,
    [orderId]);
  let providerRef = existing.rows[0]?.provider_ref;

  if (!providerRef) {
    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(
          `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64'),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: state.total_paise, currency: 'INR',
        receipt: `ORD-${orderId}`, notes: { order_id: String(orderId) }
      })
    });
    const rzp = await resp.json();
    if (!rzp.id) return res.status(502).json({ error: 'razorpay error', detail: rzp });
    providerRef = rzp.id;
    await query(
      `INSERT INTO payments (order_id, provider, provider_ref, amount_paise, status) VALUES ($1,'razorpay',$2,$3,'CREATED')`,
      [orderId, providerRef, state.total_paise]);
    await audit('customer', req.auth.customerId || null, 'create_payment', 'order', orderId, { provider_ref: providerRef });
  }
  res.json({ razorpay_order_id: providerRef, amount_paise: state.total_paise, key_id: process.env.RAZORPAY_KEY_ID });
});

// Razorpay webhook: authoritative for the gateway path. HMAC-verified.
// On capture, markOrderPaid flips the order to PAID and completes items.
router.post('/webhook/razorpay', express_raw_body, async (req, res) => {
  const sig = req.headers['x-razorpay-signature'];
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET || '')
    .update(req.rawBody).digest('hex');
  if (sig !== expected) return res.status(401).json({ error: 'bad signature' });

  const evt = JSON.parse(req.rawBody);
  const p = evt.payload?.payment?.entity;
  if (!p) return res.json({ ok: true });

  if (evt.event === 'payment.captured') {
    await query(
      `UPDATE payments SET status='PAID', provider_payment_id=$1, method=$2, paid_at=now()
       WHERE provider_ref=$3 AND status='CREATED'`,
      [p.id, p.method, p.order_id]);
    const o = await query(
      `SELECT order_id FROM payments WHERE provider_ref=$1 LIMIT 1`, [p.order_id]);
    if (o.rows[0]) {
      await markOrderPaid(o.rows[0].order_id, 'razorpay', p.order_id, p.method, 'system', null);
    }
  } else if (evt.event === 'payment.failed') {
    await query(
      `UPDATE payments SET status='FAILED', provider_payment_id=$1 WHERE provider_ref=$2 AND status='CREATED'`,
      [p.id, p.order_id]);
    await audit('system', null, 'payment_failed', 'payment', null, { provider_ref: p.order_id, payment_id: p.id });
  }
  res.json({ ok: true });
});

// Payment trail for an order (audit view).
router.get('/:orderId/trail', requireAuth(['owner', 'manager']), async (req, res) => {
  const rows = await query(
    `SELECT * FROM payments WHERE order_id = $1 ORDER BY id`,
    [Number(req.params.orderId)]);
  res.json(rows.rows);
});

function express_raw_body(req, res, next) {
  let data = [];
  req.on('data', c => data.push(c));
  req.on('end', () => { req.rawBody = Buffer.concat(data); next(); });
}

export { router as paymentsRouter };
