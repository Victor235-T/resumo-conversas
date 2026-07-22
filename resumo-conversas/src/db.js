const { Pool } = require('pg');
const { config } = require('./config');

const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: { rejectUnauthorized: false }, // Supabase
  max: 5,
  idleTimeoutMillis: 30000,
});

pool.on('error', (erro) => console.error('[db] erro no pool:', erro.message));

async function query(texto, params = []) {
  return pool.query(texto, params);
}

module.exports = { pool, query };
