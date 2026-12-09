import jwt from 'jsonwebtoken';

const SECRET = () => process.env.JWT_SECRET;
const TTL = () => Number(process.env.JWT_TTL_SECONDS || 900);

export function signToken(payload) {
  return jwt.sign(payload, SECRET(), { expiresIn: TTL() });
}

export function requireAuth(roles = null) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'missing token' });
    try {
      const claims = jwt.verify(token, SECRET());
      if (roles && !roles.includes(claims.role)) {
        return res.status(403).json({ error: 'forbidden' });
      }
      req.auth = claims;
      next();
    } catch {
      return res.status(401).json({ error: 'invalid token' });
    }
  };
}
