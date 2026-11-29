import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { migrate } from '../../../src/infrastructure/migrate.js';
import { IdentityRepository } from '../../../src/modules/identity/repositories/identity.repository.js';
import { bootstrapAdmin } from '../../../src/modules/identity/services/admin-bootstrap.service.js';
import { testDatabase } from '../../helpers/test-database.js';

test(
  'Admin bootstrap requires a verified Traveler and commits role and audit atomically',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const db = await testDatabase();
    t.after(() => db.close());
    await migrate(db.pool);
    const repository = new IdentityRepository(db.pool);
    const id = randomUUID();
    const email = `bootstrap-${id}@example.test`;
    await assert.rejects(bootstrapAdmin(repository, email), {
      message: 'A verified Traveler is required.',
    });
    await db.pool.query(
      'INSERT INTO user_account(id,email,password_hash) VALUES ($1,$2,$3)',
      [id, email, 'bootstrap-test-fixture'],
    );
    await assert.rejects(bootstrapAdmin(repository, email), {
      message: 'A verified Traveler is required.',
    });
    await db.pool.query(
      'UPDATE user_account SET verified_at=now() WHERE id=$1',
      [id],
    );
    // Force persistence failure inside this suite's private schema.
    await db.pool.query(
      "ALTER TABLE audit_record ADD CONSTRAINT test_reject_bootstrap CHECK (action <> 'local_admin_bootstrap')",
    );
    await assert.rejects(bootstrapAdmin(repository, email), { code: '23514' });
    assert.equal(
      (await db.pool.query('SELECT role FROM user_account WHERE id=$1', [id]))
        .rows[0].role,
      'traveler',
    );
    assert.equal(
      (await db.pool.query('SELECT * FROM audit_record')).rowCount,
      0,
    );
    await db.pool.query(
      'ALTER TABLE audit_record DROP CONSTRAINT test_reject_bootstrap',
    );
    await bootstrapAdmin(repository, email);
    assert.equal(
      (await db.pool.query('SELECT role FROM user_account WHERE id=$1', [id]))
        .rows[0].role,
      'local_admin',
    );
    assert.deepEqual(
      (await db.pool.query('SELECT user_id,action FROM audit_record')).rows,
      [{ user_id: id, action: 'local_admin_bootstrap' }],
    );
    await assert.rejects(bootstrapAdmin(repository, email), {
      message: 'A verified Traveler is required.',
    });
    assert.equal(
      (await db.pool.query('SELECT * FROM audit_record')).rowCount,
      1,
    );
  },
);
