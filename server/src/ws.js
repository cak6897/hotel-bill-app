import { WebSocketServer } from 'ws';
import jwt from 'jsonwebtoken';
import { query } from './db.js';

// clients: Map<orderId, Set<WebSocket>>
const rooms = new Map();

export function attachWs(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws') return socket.destroy();
    try {
      const claims = jwt.verify(url.searchParams.get('token') || '', process.env.JWT_SECRET);
      const orderId = Number(url.searchParams.get('orderId'));
      if (!orderId) { socket.destroy(); return; }
      const order = await query('SELECT hotel_id, customer_id FROM orders WHERE id = $1', [orderId]);
      if (!order.rows[0]) { socket.destroy(); return; }
      if (claims.role === 'customer' &&
          order.rows[0].customer_id !== null &&
          order.rows[0].customer_id !== claims.customerId) {
        socket.destroy();
        return;
      }
      if (claims.role !== 'customer' && order.rows[0].hotel_id !== claims.hotelId) {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, ws => {
        ws.claims = claims;
        if (!rooms.has(orderId)) rooms.set(orderId, new Set());
        rooms.get(orderId).add(ws);
        ws.on('close', () => rooms.get(orderId)?.delete(ws));
        ws.send(JSON.stringify({ type: 'connected', order_id: orderId }));
      });
    } catch {
      socket.destroy();
    }
  });

  return wss;
}

export function broadcast(orderId, event) {
  const set = rooms.get(orderId);
  if (!set) return;
  const payload = JSON.stringify(event);
  for (const ws of set) {
    if (ws.readyState === 1) ws.send(payload);
  }
}
