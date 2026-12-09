import fs from 'node:fs/promises';
import path from 'node:path';
import { query } from './db.js';

export function csvEscape(value) {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function toCsv(headers, rows) {
  const headerLine = headers.map(csvEscape).join(',');
  const body = rows.map(row => headers.map(header => csvEscape(row[header])).join(','));
  return [headerLine, ...body].join('\r\n') + '\r\n';
}

function reportDirectory(hotelId) {
  const base = process.env.REPORT_BACKUP_DIR || path.join(process.cwd(), 'backups', 'reports');
  return path.join(base, String(hotelId));
}

async function writeBackup(hotelId, periodType, bucket, csv) {
  const directory = reportDirectory(hotelId);
  await fs.mkdir(directory, { recursive: true });
  const filePath = path.join(directory, `${periodType}-${bucket}.csv`);
  await fs.writeFile(filePath, '\ufeff' + csv, 'utf8');
  return filePath;
}

async function generateDaily(hotelId, bucket) {
  const result = await query(
    `SELECT to_char(p.paid_at, 'YYYY-MM-DD"T"HH24:MI:SSOF') AS paid_at,
            p.order_id::text AS order_id, o.table_ref,
            p.provider, COALESCE(p.method, '') AS method,
            p.amount_paise::text AS amount_paise,
            ROUND(p.amount_paise::numeric / 100, 2)::text AS amount_inr
     FROM payments p JOIN orders o ON o.id = p.order_id
     WHERE o.hotel_id = $1 AND p.status = 'PAID'
       AND p.paid_at >= $2::date AND p.paid_at < $2::date + interval '1 day'
     ORDER BY p.paid_at`,
    [hotelId, bucket]
  );
  return result.rows;
}

async function generateSummary(hotelId, periodType, bucket) {
  let where = '';
  let group;
  if (periodType === 'monthly') {
    where = `p.paid_at >= $2::date AND p.paid_at < $2::date + interval '1 month'`;
    group = `to_char(date_trunc('month', p.paid_at), 'YYYY-MM')`;
  } else {
    where = `p.paid_at >= $2::date AND p.paid_at < $2::date + interval '1 year'`;
    group = `to_char(date_trunc('year', p.paid_at), 'YYYY')`;
  }
  const result = await query(
    `SELECT ${group} AS period_bucket,
            SUM(p.amount_paise)::text AS total_paise,
            ROUND(SUM(p.amount_paise)::numeric / 100, 2)::text AS total_inr,
            COUNT(*)::text AS paid_orders
     FROM payments p JOIN orders o ON o.id = p.order_id
     WHERE o.hotel_id = $1 AND p.status = 'PAID' AND ${where}
     GROUP BY ${group}`,
    [hotelId, bucket]
  );
  return result.rows;
}

export async function generateRevenueReport(hotelId, periodType, bucket) {
  let headers;
  let rows;
  if (periodType === 'daily') {
    headers = ['paid_at', 'order_id', 'table_ref', 'provider', 'method', 'amount_paise', 'amount_inr'];
    rows = await generateDaily(hotelId, bucket);
  } else {
    headers = ['period_bucket', 'total_paise', 'total_inr', 'paid_orders'];
    rows = await generateSummary(hotelId, periodType, bucket);
  }
  const csv = toCsv(headers, rows);
  const filePath = await writeBackup(hotelId, periodType, bucket, csv);
  await query(
    `INSERT INTO report_backups
       (hotel_id, period_type, period_bucket, file_path, row_count)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (hotel_id, period_type, period_bucket)
     DO UPDATE SET file_path = EXCLUDED.file_path,
                   row_count = EXCLUDED.row_count,
                   generated_at = now()`,
    [hotelId, periodType, bucket, filePath, rows.length]
  );
  return { csv, filePath, rowCount: rows.length };
}

export async function generateCurrentReports() {
  const hotels = await query('SELECT id FROM hotels');
  for (const hotel of hotels.rows) {
    const now = await query('SELECT current_date::text AS day, date_trunc(\'month\', now())::date::text AS month, date_trunc(\'year\', now())::date::text AS year');
    const dates = now.rows[0];
    await generateRevenueReport(hotel.id, 'daily', dates.day);
    await generateRevenueReport(hotel.id, 'monthly', dates.month);
    await generateRevenueReport(hotel.id, 'yearly', dates.year);
  }
}

export function startReportScheduler() {
  generateCurrentReports().catch(error => console.error('Initial report generation failed', error));
  const interval = setInterval(() => {
    generateCurrentReports().catch(error => console.error('Scheduled report generation failed', error));
  }, 60 * 60 * 1000);
  interval.unref();
}
