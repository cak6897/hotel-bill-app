import { Router } from 'express';
import { query, audit, withTransaction } from '../db.js';
import { requireAuth } from '../auth.js';
import { computeBill, formatInvoiceNumber } from '../tax.js';
import { broadcast } from '../ws.js';

const router = Router();

const ITEM_STATUSES = ['ORDERED', 'SERVED', 'COMPLETED'];

async function loadOrderState(orderId) {
  const order = await query('SELECT * FROM orders WHERE id = $1', [orderId]);
  if (!order.rows[0]) return null;
  const items = await query(
    `SELECT oi.id, oi.menu_item_id, oi.name_snapshot AS name, oi.unit_paise, oi.qty, oi.gst_rate_bp,
            oi.status, oi.state_at
     FROM order_items oi WHERE oi.order_id = $1 ORDER BY oi.id`,
    [orderId]
  );
  const bill = computeBill(items.rows);
  const payment = await query(
    `SELECT provider, status, amount_paise, provider_payment_id, method FROM payments
     WHERE order_id = $1 ORDER BY id DESC LIMIT 1`,
    [orderId]
  );
  const inv = formatInvoiceNumber(order.rows[0].hotel_id, orderId, order.rows[0].created_at);
  return {
    order_id: orderId,
    status: order.rows[0].status,
    version: order.rows[0].version,
    table_ref: order.rows[0].table_ref,
    invoice_number: inv,
    ...bill,
    payment: payment.rows[0] || null
  };
}

async function emitOrderUpdate(orderId) {
  const state = await loadOrderState(orderId);
  if (state) broadcast(orderId, { type: 'order.updated', version: state.version, order: state });
  return state;
}

// Single writer for "order is paid": records the payment trail, flips the
// order to PAID, completes kitchen items and fans out to all three profiles.
// Used by BOTH payment paths: direct hotel UPI and Razorpay webhook.
async function markOrderPaid(orderId, provider, providerRef, method, actorType, actorId) {
  await withTransaction(async (client) => {
    const order = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!order.rows[0]) return;
    if (order.rows[0].status === 'PAID') return;
    if (order.rows[0].status !== 'BILLED') throw new Error('order is not billable');

    const items = await client.query(
      'SELECT unit_paise, qty, gst_rate_bp FROM order_items WHERE order_id = $1',
      [orderId]
    );
    const state = computeBill(items.rows);
    if (provider === 'razorpay') {
      const existing = await client.query(
        `SELECT id FROM payments
         WHERE order_id = $1 AND provider = 'razorpay' AND provider_ref = $2 AND status = 'PAID'`,
        [orderId, providerRef]
      );
      if (!existing.rows[0]) {
        await client.query(
          `INSERT INTO payments (order_id, provider, provider_ref, amount_paise, status, method, paid_at)
           VALUES ($1,$2,$3,$4,'PAID',$5, now())`,
          [orderId, provider, providerRef || null, state.total_paise, method || null]
        );
      }
    } else {
      await client.query(
        `INSERT INTO payments (order_id, provider, provider_ref, amount_paise, status, method, paid_at)
         VALUES ($1,$2,$3,$4,'PAID',$5, now())`,
        [orderId, provider, providerRef || null, state.total_paise, method || null]
      );
    }
    await client.query(
      `UPDATE order_items SET status = 'COMPLETED', state_at = now()
       WHERE order_id = $1 AND status <> 'COMPLETED'`,
      [orderId]
    );
    await client.query(
      'UPDATE orders SET status = $1, version = version + 1 WHERE id = $2',
      ['PAID', orderId]
    );
    await client.query(
      `INSERT INTO audit_log (actor_type, actor_id, action, entity, entity_id, detail)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [actorType, actorId, 'payment_received', 'order', orderId,
       JSON.stringify({ provider, method })]
    );
  });
  return emitOrderUpdate(orderId);
}

// Staff creates an order for a table/room.
router.post('/', requireAuth(['owner', 'manager', 'waiter', 'cashier']), async (req, res) => {
  const { table_ref, customer_id } = req.body;
  const tableRef = String(table_ref || 'T-1').trim();
  if (!tableRef || tableRef.length > 80) {
    return res.status(400).json({ error: 'invalid table/room reference' });
  }
  const r = await query(
    `INSERT INTO orders (hotel_id, table_ref, customer_id, created_by) VALUES ($1,$2,$3,$4) RETURNING id`,
    [req.auth.hotelId, tableRef, customer_id || null, req.auth.staffId]
  );
  await audit('staff', req.auth.staffId, 'create_order', 'order', r.rows[0].id, { table_ref });
  await emitOrderUpdate(r.rows[0].id);
  res.json(await loadOrderState(r.rows[0].id));
});

// Add an item. Server recomputes price + GST from menu; client price is ignored.
// Client sends Idempotency-Key header; retries are safe.
router.post('/:id/items', requireAuth(['owner', 'manager', 'waiter', 'cashier']), async (req, res) => {
  const orderId = Number(req.params.id);
  const key = req.headers['idempotency-key'];
  if (!key) return res.status(400).json({ error: 'idempotency-key header required' });

  const order = await query('SELECT id, hotel_id, status FROM orders WHERE id = $1', [orderId]);
  if (!order.rows[0]) return res.status(404).json({ error: 'order not found' });
  if (order.rows[0].hotel_id !== req.auth.hotelId) return res.status(403).json({ error: 'wrong hotel' });
  if (order.rows[0].status !== 'OPEN') return res.status(409).json({ error: `order is ${order.rows[0].status}` });

  const item = await query(
    `SELECT id, name, price_paise, gst_rate_bp FROM menu_items WHERE id = $1 AND hotel_id = $2 AND available = true`,
    [Number(req.body.menu_item_id), req.auth.hotelId]
  );
  if (!item.rows[0]) return res.status(400).json({ error: 'menu item not available' });
  const qty = Number(req.body.qty || 1);
  if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
    return res.status(400).json({ error: 'qty must be an integer from 1 to 999' });
  }

  await withTransaction(async (client) => {
    const dup = await client.query(
      'SELECT id FROM order_items WHERE order_id = $1 AND idempotency_key = $2',
      [orderId, key]
    );
    if (dup.rows[0]) return;
    await client.query(
      `INSERT INTO order_items (order_id, menu_item_id, name_snapshot, unit_paise, qty, gst_rate_bp, idempotency_key, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'ORDERED')`,
      [orderId, item.rows[0].id, item.rows[0].name, item.rows[0].price_paise, qty, item.rows[0].gst_rate_bp, key]
    );
    await client.query('UPDATE orders SET version = version + 1 WHERE id = $1', [orderId]);
  });
  await audit('staff', req.auth.staffId, 'add_item', 'order', orderId,
    { menu_item_id: req.body.menu_item_id, qty, key });
  res.json(await emitOrderUpdate(orderId));
});

// Full current state (also used for resync after WS reconnect).
router.get('/:id', requireAuth(['owner', 'manager', 'waiter', 'cashier', 'chef', 'customer']), async (req, res) => {
  const orderId = Number(req.params.id);
  const order = await query('SELECT hotel_id, customer_id FROM orders WHERE id = $1', [orderId]);
  if (!order.rows[0]) return res.status(404).json({ error: 'not found' });
  if (req.auth.role === 'customer') {
    if (order.rows[0].customer_id === null) {
      const claimed = await withTransaction(async (client) => client.query(
        'UPDATE orders SET customer_id = $1 WHERE id = $2 AND customer_id IS NULL RETURNING customer_id',
        [req.auth.customerId, orderId]
      ));
      if (!claimed.rows[0]) return res.status(409).json({ error: 'order already claimed' });
    } else if (order.rows[0].customer_id !== req.auth.customerId) {
      return res.status(403).json({ error: 'wrong customer' });
    }
  } else if (order.rows[0].hotel_id !== req.auth.hotelId) {
    return res.status(403).json({ error: 'wrong hotel' });
  }
  const state = await loadOrderState(orderId);
  if (!state) return res.status(404).json({ error: 'not found' });
  res.json(state);
});

// Manager/waiter advance a line item: ORDERED -> SERVED -> COMPLETED.
// Visible live in staff, kitchen and customer profiles.
router.post('/:id/items/:itemId/status',
  requireAuth(['owner', 'manager', 'waiter']), async (req, res) => {
  const orderId = Number(req.params.id);
  const itemId = Number(req.params.itemId);
  const status = String(req.body.status || '').toUpperCase();
  if (!ITEM_STATUSES.includes(status)) return res.status(400).json({ error: 'invalid status' });

  const order = await query('SELECT id, hotel_id, status FROM orders WHERE id = $1', [orderId]);
  if (!order.rows[0]) return res.status(404).json({ error: 'order not found' });
  if (order.rows[0].hotel_id !== req.auth.hotelId) return res.status(403).json({ error: 'wrong hotel' });
  if (['PAID', 'VOID'].includes(order.rows[0].status)) {
    return res.status(409).json({ error: `order is ${order.rows[0].status}` });
  }
  const current = await query(
    'SELECT status FROM order_items WHERE id = $1 AND order_id = $2',
    [itemId, orderId]
  );
  if (!current.rows[0]) return res.status(404).json({ error: 'item not in order' });
  const allowed = (current.rows[0].status === 'ORDERED' && status === 'SERVED') ||
    (current.rows[0].status === 'SERVED' && status === 'COMPLETED');
  if (!allowed) return res.status(409).json({ error: `cannot change item from ${current.rows[0].status} to ${status}` });

  const r = await query(
    `UPDATE order_items SET status = $1, state_at = now()
     WHERE id = $2 AND order_id = $3 AND status = $4 RETURNING id`,
    [status, itemId, orderId, current.rows[0].status]
  );
  if (!r.rows[0]) return res.status(404).json({ error: 'item not in order' });

  await query('UPDATE orders SET version = version + 1 WHERE id = $1', [orderId]);
  await audit('staff', req.auth.staffId, 'item_status', 'order_item', itemId, { status, order_id: orderId });
  res.json(await emitOrderUpdate(orderId));
});

// Raise the bill.
router.post('/:id/bill', requireAuth(['owner', 'manager', 'waiter', 'cashier']), async (req, res) => {
  const orderId = Number(req.params.id);
  const r = await query(
    `UPDATE orders SET status = 'BILLED', version = version + 1
     WHERE id = $1 AND hotel_id = $2 AND status = 'OPEN' RETURNING id`,
    [orderId, req.auth.hotelId]
  );
  if (!r.rows[0]) return res.status(409).json({ error: 'order not open' });
  await audit('staff', req.auth.staffId, 'raise_bill', 'order', orderId);
  res.json(await emitOrderUpdate(orderId));
});

router.post('/:id/void', requireAuth(['owner', 'manager']), async (req, res) => {
  const orderId = Number(req.params.id);
  const r = await query(
    `UPDATE orders SET status = 'VOID', version = version + 1
     WHERE id = $1 AND hotel_id = $2 AND status IN ('OPEN','BILLED') RETURNING id`,
    [orderId, req.auth.hotelId]
  );
  if (!r.rows[0]) return res.status(409).json({ error: 'cannot void' });
  await audit('staff', req.auth.staffId, 'void_order', 'order', orderId);
  res.json(await emitOrderUpdate(orderId));
});

export { router as ordersRouter, loadOrderState, emitOrderUpdate, markOrderPaid };
