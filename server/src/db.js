import pg from 'pg';

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000
});

export async function query(text, params) {
  return pool.query(text, params);
}

export async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function audit(actorType, actorId, action, entity, entityId, detail = {}) {
  await query(
    'INSERT INTO audit_log (actor_type, actor_id, action, entity, entity_id, detail) VALUES ($1,$2,$3,$4,$5,$6)',
    [actorType, actorId, action, entity, entityId, JSON.stringify(detail)]
  );
}
