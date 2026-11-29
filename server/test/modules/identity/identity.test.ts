import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../../src/app.js';
import { testDatabase } from '../../helpers/test-database.js';
import { migrate } from '../../../src/infrastructure/migrate.js';
import { digest } from '../../../src/modules/identity/security/identity.crypto.js';

test(
  'Identity on isolated PostgreSQL with actual local SMTP',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const url = process.env.GOEASE_TEST_DATABASE_URL!;
    assert(new URL(url).pathname.endsWith('_test'));
    const database = await testDatabase();
    const pool = database.pool;
    await migrate(pool);
    const server = createApp(
      () => {},
      async () => {
        await pool.query('SELECT 1');
      },
      pool,
    ).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await database.close();
    });
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    const email = 'test-' + randomUUID() + '@example.test';
    const password = randomUUID() + 'Aa1!';
    async function call(path: string, body?: unknown, cookie = '') {
      const response = await fetch(base + '/api/v1/auth/' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5181',
          Cookie: cookie,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return {
        status: response.status,
        body: (await response.json()) as {
          data: { challengeId: string; message: string };
        },
        cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '',
      };
    }
    async function otp() {
      const list = (await (
        await fetch('http://127.0.0.1:8025/api/v1/messages')
      ).json()) as { messages: { ID: string; To: { Address: string }[] }[] };
      const message = list.messages.find((m: { To: { Address: string }[] }) =>
        m.To.some((to) => to.Address === email),
      );
      assert(message, 'Real SMTP mail must arrive');
      const detail = (await (
        await fetch('http://127.0.0.1:8025/api/v1/message/' + message.ID)
      ).json()) as { Text: string };
      return detail.Text.match(/\b\d{6}\b/)![0];
    }
    assert.equal((await call('me')).status, 401);
    assert.equal((await fetch(base + '/api/v1/health')).status, 200);
    assert.equal(
      (await call('register', { email, password, role: 'local_admin' })).status,
      400,
    );
    const registered = await call('register', {
      email: email.toUpperCase(),
      password,
    });
    assert.equal(registered.status, 202);
    const code = await otp();
    const challengeId = registered.body.data.challengeId;
    assert.equal((await call('login', { email, password })).status, 401);
    assert.equal(
      (await call('verify', { challengeId, code: '000000' })).status,
      400,
    );
    assert.equal((await call('verify', { challengeId, code })).status, 200);
    assert.equal((await call('verify', { challengeId, code })).status, 400);
    const duplicate = await call('register', { email, password });
    assert.equal(duplicate.status, 202);
    assert.equal(duplicate.body.data.message, registered.body.data.message);
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int n FROM user_account WHERE email=$1',
          [email],
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (await call('login', { email, password: 'incorrect-password' })).status,
      401,
    );
    const login = await call('login', { email, password });
    assert.equal(login.status, 200);
    assert.equal((await call('me', undefined, login.cookie)).status, 200);
    assert.equal((await call('admin', undefined, login.cookie)).status, 403);
    assert.equal((await call('logout', {}, login.cookie)).status, 200);
    assert.equal((await call('me', undefined, login.cookie)).status, 401);
    const fresh = await call('login', { email, password });
    await pool.query(
      "UPDATE user_session SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
      [digest(fresh.cookie.split('=')[1]!)],
    );
    assert.equal((await call('me', undefined, fresh.cookie)).status, 401);
    const revoked = await call('login', { email, password });
    await pool.query(
      'UPDATE user_session SET revoked_at=now() WHERE token_hash=$1',
      [digest(revoked.cookie.split('=')[1]!)],
    );
    assert.equal((await call('me', undefined, revoked.cookie)).status, 401);
    await pool.query(
      "UPDATE user_account SET role='local_admin' WHERE email=$1",
      [email],
    );
    const admin = await call('login', { email, password });
    assert.equal((await call('admin', undefined, admin.cookie)).status, 200);
    const dump = JSON.stringify(
      (
        await pool.query(
          'SELECT password_hash FROM user_account WHERE email=$1',
          [email],
        )
      ).rows,
    );
    assert(!dump.includes(password));
    const anotherEmail = 'expiry-' + randomUUID() + '@example.test';
    const pending = await call('register', { email: anotherEmail, password });
    await pool.query(
      "UPDATE email_challenge SET expires_at=now()-interval '1 second' WHERE id=$1",
      [pending.body.data.challengeId],
    );
    assert.equal(
      (
        await call('verify', {
          challengeId: pending.body.data.challengeId,
          code: '123456',
        })
      ).status,
      400,
    );
    const csrf = await fetch(base + '/api/v1/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://evil.test',
        Cookie: admin.cookie,
      },
      body: '{}',
    });
    assert.equal(csrf.status, 403);
    const limitedEmail = 'limited-' + randomUUID() + '@example.test';
    for (let i = 0; i < 10; i++)
      await call('login', { email: limitedEmail, password });
    assert.equal(
      (await call('login', { email: limitedEmail, password })).status,
      429,
    );
  },
);
