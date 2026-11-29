import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { createDatabasePool } from './database.js';
export async function migrate(pool: Pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(5010501)');
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migration (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const directory = new URL('../../migrations/', import.meta.url);
    for (const file of (await readdir(directory))
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      const sql = await readFile(new URL(file, directory), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const existing = await client.query(
        'SELECT checksum FROM schema_migration WHERE version=$1',
        [file],
      );
      if (existing.rowCount) {
        if (existing.rows[0].checksum !== checksum)
          throw new Error('Applied migration checksum mismatch.');
        continue;
      }
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migration(version,checksum) VALUES ($1,$2)',
        [file, checksum],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.GOEASE_DATABASE_URL)
    throw new Error('GOEASE_DATABASE_URL is required.');
  const pool = createDatabasePool(process.env.GOEASE_DATABASE_URL);
  try {
    await migrate(pool);
    console.log('Database migrations applied.');
  } finally {
    await pool.end();
  }
}
