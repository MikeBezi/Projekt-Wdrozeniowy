const {Pool, types} = require('pg');

types.setTypeParser(1082, value => value);

let pool = null;

function initPool() {
  pool = new Pool({
    host: process.env.POSTGRES_HOST || '127.0.0.1',
    port: Number(process.env.POSTGRES_PORT || 5432),
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    database: process.env.POSTGRES_DB,
    max: 10,
    connectionTimeoutMillis: 2000
  });
  pool.on('error', err => console.error('Postgres:', err.message));
}

function unavailable(error) {
  const wrapped = new Error('Baza niedostępna. Uruchom docker compose up -d w katalogu projektu.');
  wrapped.status = 503;
  wrapped.cause = error;
  return wrapped;
}

async function query(text, params) {
  if (!pool) throw unavailable();
  try {
    return await pool.query(text, params);
  } catch (error) {
    if (error.status) throw error;
    const code = error.code || error.errors?.[0]?.code;
    if (['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', '57P01', '3D000', '28P01'].includes(code)) throw unavailable(error);
    throw error;
  }
}

async function withTransaction(fn) {
  if (!pool) throw unavailable();
  let client;
  try {
    client = await pool.connect();
  } catch (error) {
    throw unavailable(error);
  }
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* połączenie mogło paść */ }
    throw error;
  } finally {
    client.release();
  }
}

async function ping() {
  if (!pool) return false;
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

module.exports = {initPool, query, withTransaction, ping};
