import { Router } from 'express';
import { query } from '../db.js';
import { requireAuth } from '../auth.js';
import { generateRevenueReport } from '../reports.js';

const router = Router();

// Revenue reports for the hotel manager/owner: daily, monthly and annual
// views over confirmed (PAID) payments of every channel (hotel UPI, cash,
// Razorpay).
router.get('/revenue', requireAuth(['owner', 'manager']), async (req, res) => {
  const hotelId = req.auth.hotelId;
  const base = `FROM payments p JOIN orders o ON o.id = p.order_id
                WHERE o.hotel_id = $1 AND p.status = 'PAID'`;

  const totals = await query(
    `SELECT
       COALESCE(SUM(CASE WHEN p.paid_at >= date_trunc('day', now())   THEN p.amount_paise END), 0) AS today_paise,
       COALESCE(SUM(CASE WHEN p.paid_at >= date_trunc('month', now()) THEN p.amount_paise END), 0) AS month_paise,
       COALESCE(SUM(CASE WHEN p.paid_at >= date_trunc('year', now())  THEN p.amount_paise END), 0) AS year_paise,
       COUNT(*) AS paid_orders
     ${base}`,
    [hotelId]
  );

  const daily = await query(
    `SELECT to_char(p.paid_at::date, 'YYYY-MM-DD') AS bucket,
            SUM(p.amount_paise) AS total_paise, COUNT(*) AS orders
     ${base} AND p.paid_at >= now() - interval '7 days'
     GROUP BY 1 ORDER BY 1`,
    [hotelId]
  );

  const monthly = await query(
    `SELECT to_char(date_trunc('month', p.paid_at), 'YYYY-MM') AS bucket,
            SUM(p.amount_paise) AS total_paise, COUNT(*) AS orders
     ${base} AND p.paid_at >= date_trunc('month', now()) - interval '5 months'
     GROUP BY 1 ORDER BY 1`,
    [hotelId]
  );

  const annual = await query(
    `SELECT to_char(date_trunc('year', p.paid_at), 'YYYY') AS bucket,
            SUM(p.amount_paise) AS total_paise, COUNT(*) AS orders
     ${base}
     GROUP BY 1 ORDER BY 1`,
    [hotelId]
  );

  res.json({
    totals: totals.rows[0],
    daily: daily.rows,
    monthly: monthly.rows,
    annual: annual.rows
  });
});

router.get('/export/:period', requireAuth(['owner', 'manager']), async (req, res) => {
  const period = String(req.params.period).toLowerCase();
  if (!['daily', 'monthly', 'yearly'].includes(period)) {
    return res.status(400).json({ error: 'period must be daily, monthly, or yearly' });
  }
  const dates = await query(
    `SELECT current_date::text AS daily,
            date_trunc('month', now())::date::text AS monthly,
            date_trunc('year', now())::date::text AS yearly`
  );
  const bucket = dates.rows[0][period];
  const report = await generateRevenueReport(req.auth.hotelId, period, bucket);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${period}-${bucket}.csv"`);
  res.send('\ufeff' + report.csv);
});

router.post('/generate', requireAuth(['owner', 'manager']), async (req, res) => {
  const period = String(req.body.period || '').toLowerCase();
  if (!['daily', 'monthly', 'yearly'].includes(period)) {
    return res.status(400).json({ error: 'period must be daily, monthly, or yearly' });
  }
  const dates = await query(
    `SELECT current_date::text AS daily,
            date_trunc('month', now())::date::text AS monthly,
            date_trunc('year', now())::date::text AS yearly`
  );
  const bucket = dates.rows[0][period];
  const report = await generateRevenueReport(req.auth.hotelId, period, bucket);
  res.json({ period, bucket, row_count: report.rowCount, backup_saved: true });
});

export { router as reportsRouter };
