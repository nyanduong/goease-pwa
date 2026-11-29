import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabasePool } from '../../src/infrastructure/database.js';

// Each suite has its own schema, including rate-limit counters and migration ledger.
export async function testDatabase() {
  const url = new URL(process.env.GOEASE_TEST_DATABASE_URL!);
  assert(url.pathname.endsWith('_test'));
  assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  const owner = createDatabasePool(url.toString());
  const schema = 'test_' + randomUUID().replaceAll('-', '');
  await owner.query(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const pool = createDatabasePool(url.toString());
  return {
    pool,
    async close() {
      await pool.end();
      await owner.query(`DROP SCHEMA "${schema}" CASCADE`);
      await owner.end();
    },
  };
}
