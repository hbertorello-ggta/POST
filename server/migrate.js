import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool as defaultPool } from './db.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

/**
 * Aplica las migraciones pendientes en orden lexicografico.
 * - poolArg permite usar un pool/schema aislado en tests.
 * - Los archivos *.down.sql se ignoran: son el rollback manual documentado.
 */
export async function migrate(poolArg = defaultPool, log = console.log) {
  const pool = poolArg?.query ? poolArg : defaultPool;
  const logger = typeof poolArg === 'function' ? poolArg : log;
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql'))
    .sort();
  for (const file of files) {
    if (done.has(file)) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      logger('migracion aplicada: ' + file);
    } catch (e) {
      await client.query('ROLLBACK');
      throw new Error('Fallo ' + file + ': ' + e.message);
    } finally {
      client.release();
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrate().then(() => defaultPool.end()).catch((e) => { console.error(e.message); process.exit(1); });
}
