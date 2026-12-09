import { Router } from 'express';
import { query, audit } from '../db.js';
import { requireAuth } from '../auth.js';

const router = Router();

router.get('/:hotelId', async (req, res) => {
  const rows = await query(
    `SELECT id, name, price_paise, gst_rate_bp, hsn_sac, category, available
     FROM menu_items WHERE hotel_id = $1 ORDER BY category, name`,
    [Number(req.params.hotelId)]
  );
  res.json(rows.rows);
});

// Upsert menu item with price + GST. Only owner/manager.
const CATEGORIES = ['Beverages', 'Breakfast', 'Lunch', 'Dinner'];

router.put('/', requireAuth(['owner', 'manager']), async (req, res) => {
  const { name, price_paise, gst_rate_bp, hsn_sac, category } = req.body;
  if (!CATEGORIES.includes(category)) {
    return res.status(400).json({ error: `category must be one of: ${CATEGORIES.join(', ')}` });
  }
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'name is required' });
  }
  if (name.trim().length > 120) {
    return res.status(400).json({ error: 'name is too long' });
  }
  if (!Number.isInteger(price_paise) || price_paise < 0 || price_paise > 99999999 ||
      !Number.isInteger(gst_rate_bp) || gst_rate_bp < 0 || gst_rate_bp > 10000) {
    return res.status(400).json({ error: 'invalid price or GST rate' });
  }
  const r = await query(
    `INSERT INTO menu_items (hotel_id, name, price_paise, gst_rate_bp, hsn_sac, category)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (hotel_id, name) DO UPDATE SET
       price_paise = $3, gst_rate_bp = $4, hsn_sac = $5, category = $6,
       available = true, updated_at = now()
     RETURNING *`,
    [req.auth.hotelId, name, price_paise, gst_rate_bp, hsn_sac || null, category]
  );
  await audit('staff', req.auth.staffId, 'upsert_menu_item', 'menu_item', r.rows[0].id,
    { name, price_paise, gst_rate_bp });
  res.json(r.rows[0]);
});

router.delete('/:id', requireAuth(['owner', 'manager']), async (req, res) => {
  await query('UPDATE menu_items SET available = false, updated_at = now() WHERE id = $1 AND hotel_id = $2',
    [Number(req.params.id), req.auth.hotelId]);
  await audit('staff', req.auth.staffId, 'disable_menu_item', 'menu_item', Number(req.params.id));
  res.json({ ok: true });
});

export { router as menuRouter };
