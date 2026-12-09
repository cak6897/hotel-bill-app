import 'dotenv/config';
import 'express-async-errors';
import express from 'express';
import http from 'node:http';
import { authRouter } from './routes/auth.js';
import { menuRouter } from './routes/menu.js';
import { ordersRouter } from './routes/orders.js';
import { paymentsRouter } from './routes/payments.js';
import { kitchenRouter } from './routes/kitchen.js';
import { reportsRouter } from './routes/reports.js';
import { attachWs } from './ws.js';
import { pool } from './db.js';
import { startReportScheduler } from './reports.js';

const app = express();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'change-me-64-random-bytes') {
  throw new Error('JWT_SECRET must be configured');
}
if (process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters');
}
const jwtTtl = Number(process.env.JWT_TTL_SECONDS || 900);
if (!Number.isInteger(jwtTtl) || jwtTtl < 60 || jwtTtl > 86400) {
  throw new Error('JWT_TTL_SECONDS must be an integer from 60 to 86400');
}
if (process.env.NODE_ENV === 'production') {
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) throw new Error('RAZORPAY_WEBHOOK_SECRET must be configured');
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    throw new Error('Razorpay credentials must be configured');
  }
  if (!process.env.SMS_PROVIDER_URL) throw new Error('SMS_PROVIDER_URL must be configured');
}

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
app.use('/payments', express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(express.json({ limit: '64kb' }));

app.get('/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true, ts: Date.now() });
});

// Per-IP rate limit for authentication endpoints.
const hits = new Map();
app.use(['/auth/customer', '/auth/staff/login'], (req, res, next) => {
  const now = Date.now();
  const arr = (hits.get(req.ip) || []).filter(t => now - t < 60000);
  arr.push(now);
  hits.set(req.ip, arr);
  if (arr.length > 20) return res.status(429).json({ error: 'rate limited' });
  next();
});

app.use('/auth', authRouter);
app.use('/menu', menuRouter);
app.use('/orders', ordersRouter);
app.use('/payments', paymentsRouter);
app.use('/kitchen', kitchenRouter);
app.use('/reports', reportsRouter);

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(error.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'internal server error' : error.message
  });
});

const server = http.createServer(app);
attachWs(server);
startReportScheduler();

const port = process.env.PORT || 8080;
server.listen(port, () => console.log(`hotel-bill-server listening on :${port}`));
