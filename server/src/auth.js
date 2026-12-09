import jwt from 'jsonwebtoken';
import { query } from './db.js';

const SECRET = () => process.env.JWT_SECRET;
const TTL = () => Number(process.env.JWT_TTL_SECONDS || 900);

export function signToken(payload) {
  return jwt.sign(payload, SECRET(), { expiresIn: TTL() });
}

export function signCustomerToken(customerId) {
  return jwt.sign(
    { role: 'customer', customerId },
    SECRET(),
    { expiresIn: Number(process.env.CUSTOMER_JWT_TTL_SECONDS || 2592000) }
  );
}

export function requireAuth(roles = null) {
  return async (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'missing token' });
    try {
      const claims = jwt.verify(token, SECRET());
      if (roles && !roles.includes(claims.role)) {
        return res.status(403).json({ error: 'forbidden' });
      }
      if (claims.role === 'customer') {
        if (!claims.customerId) return res.status(401).json({ error: 'invalid customer token' });
        const customer = await query(
          'SELECT id, verified_at FROM customers WHERE id = $1',
          [claims.customerId]
        );
        if (!customer.rows[0]?.verified_at) {
          return res.status(401).json({ error: 'customer access revoked' });
        }
      } else {
        if (!claims.staffId || !claims.hotelId) {
          return res.status(401).json({ error: 'invalid staff token' });
        }
        const staff = await query(
          'SELECT id, role, hotel_id, active FROM staff WHERE id = $1',
          [claims.staffId]
        );
        if (!staff.rows[0]?.active || staff.rows[0].hotel_id !== claims.hotelId ||
            staff.rows[0].role !== claims.role) {
          return res.status(401).json({ error: 'staff access revoked' });
        }
      }
      req.auth = claims;
      next();
    } catch {
      return res.status(401).json({ error: 'invalid token' });
    }
  };
}
