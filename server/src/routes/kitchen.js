import { Router } from 'express';
import { query, audit } from '../db.js';
import { requireAuth } from '../auth.js';

const router = Router();

// Kitchen display: clubbed quantities per menu item across all live orders.
// Chef is read-only; manager/waiter drive item states from the staff app.
router.get('/', requireAuth(['owner', 'manager', 'waiter', 'cashier', 'chef']), async (req, res) => {
  const rows = await query(
    `SELECT oi.menu_item_id, mi.name,
            COALESCE(SUM(CASE WHEN oi.status = 'ORDERED'  THEN oi.qty ELSE 0 END), 0) AS ordered_qty,
            COALESCE(SUM(CASE WHEN oi.status = 'SERVED'   THEN oi.qty ELSE 0 END), 0) AS served_qty,
            COALESCE(SUM(CASE WHEN oi.status = 'COMPLETED' THEN oi.qty ELSE 0 END), 0) AS completed_qty
     FROM order_items oi
     JOIN orders o      ON o.id = oi.order_id
     JOIN menu_items mi ON mi.id = oi.menu_item_id
     WHERE o.hotel_id = $1 AND o.status IN ('OPEN','BILLED')
     GROUP BY oi.menu_item_id, mi.name
     HAVING SUM(CASE WHEN oi.status IN ('ORDERED','SERVED') THEN oi.qty ELSE 0 END) > 0
     ORDER BY ordered_qty DESC, mi.name`,
    [req.auth.hotelId]
  );
  res.json(rows.rows);
});

export { router as kitchenRouter };
