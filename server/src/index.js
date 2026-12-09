import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import { authRouter } from './routes/auth.js';
import { menuRouter } from './routes/menu.js';
import { ordersRouter } from './routes/orders.js';
import { paymentsRouter } from './routes/payments.js';
import { kitchenRouter } from './routes/kitchen.js';
import { reportsRouter } from './routes/reports.js';
import { attachWs } from './ws.js';

const app = express();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'change-me-64-random-bytes') {
  throw new Error('JWT_SECRET must be configured');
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
app.use(express.json());

app.get('/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));
app.use('/auth', authRouter);
app.use('/menu', menuRouter);
app.use('/orders', ordersRouter);
app.use('/payments', paymentsRouter);
app.use('/kitchen', kitchenRouter);
app.use('/reports', reportsRouter);

// naive per-IP rate limit for OTP endpoints (upgrade to Redis limiter at scale)
const hits = new Map();
app.use('/auth/customer', (req, res, next) => {
  const now = Date.now();
  const arr = (hits.get(req.ip) || []).filter(t => now - t < 60000);
  arr.push(now);
  hits.set(req.ip, arr);
  if (arr.length > 10) return res.status(429).json({ error: 'rate limited' });
  next();
});

const server = http.createServer(app);
attachWs(server);

const port = process.env.PORT || 8080;
server.listen(port, () => console.log(`hotel-bill-server listening on :${port}`));
