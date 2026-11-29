import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { testDatabase } from '../helpers/test-database.js';
import { migrate } from '../../src/infrastructure/migrate.js';
test(
  '002 preserves existing 001 account and verification challenge, and reruns safely',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const db = await testDatabase();
    t.after(() => db.close());
    const sql = await readFile(
      new URL('../../migrations/001_identity.sql', import.meta.url),
      'utf8',
    );
    await db.pool.query(sql);
    await db.pool.query(
      'CREATE TABLE schema_migration(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    await db.pool.query(
      'INSERT INTO schema_migration(version,checksum) VALUES ($1,$2)',
      ['001_identity.sql', createHash('sha256').update(sql).digest('hex')],
    );
    const user = randomUUID(),
      challenge = randomUUID();
    await db.pool.query(
      'INSERT INTO user_account(id,email,password_hash) VALUES ($1,$2,$3)',
      [user, 'preserve@example.test', 'existing-test-hash'],
    );
    await db.pool.query(
      "INSERT INTO email_challenge(id,user_id,code_hash,expires_at) VALUES ($1,$2,$3,now()+interval '10 minutes')",
      [challenge, user, 'existing-code-hash'],
    );
    const before = (await db.pool.query('SELECT * FROM user_account')).rows[0];
    await migrate(db.pool);
    await migrate(db.pool);
    const after = (await db.pool.query('SELECT * FROM user_account')).rows[0];
    for (const key of Object.keys(before))
      assert.deepEqual(after[key], before[key]);
    assert.equal(after.display_name, '');
    assert.equal(after.google_sub, null);
    assert.equal(
      (
        await db.pool.query('SELECT purpose FROM email_challenge WHERE id=$1', [
          challenge,
        ])
      ).rows[0].purpose,
      'email_verification',
    );
  },
);
