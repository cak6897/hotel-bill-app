import { WebSocketServer } from 'ws';
import jwt from 'jsonwebtoken';

// clients: Map<orderId, Set<WebSocket>>
const rooms = new Map();

export function attachWs(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws') return socket.destroy();
    try {
      const claims = jwt.verify(url.searchParams.get('token') || '', process.env.JWT_SECRET);
      wss.handleUpgrade(req, socket, head, ws => {
        ws.claims = claims;
        const orderId = Number(url.searchParams.get('orderId'));
        if (!orderId) { ws.close(); return; }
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
