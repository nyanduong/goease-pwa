import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../../src/app.js';
import { testDatabase } from '../../helpers/test-database.js';
import { readLocalIdentityMode } from '../../../src/config/identity.config.js';
import { migrate } from '../../../src/infrastructure/migrate.js';

test('local verification bypass requires explicit opt-in and rejects production or remote endpoints', () => {
  assert.equal(readLocalIdentityMode({}), false);
  const env = {
    GOEASE_LOCAL_SKIP_EMAIL_VERIFICATION: 'true',
    GOEASE_DATABASE_URL: 'postgresql://role@localhost/goease_test',
  };
  assert.equal(readLocalIdentityMode(env), true);
  assert.throws(() =>
    readLocalIdentityMode({ ...env, NODE_ENV: 'production' }),
  );
  assert.throws(() =>
    readLocalIdentityMode({
      ...env,
      GOEASE_DATABASE_URL: 'postgresql://role@remote.example/db',
    }),
  );
  assert.throws(() =>
    readLocalIdentityMode({ ...env, GOEASE_WEB_ORIGIN: 'https://example.com' }),
  );
});

test(
  'local registration skips SMTP and OTP while disabling bypass rejects unverified sessions',
  {
    skip: !process.env.GOEASE_TEST_DATABASE_URL,
  },
  async (t) => {
    const url = process.env.GOEASE_TEST_DATABASE_URL!;
    assert(new URL(url).pathname.endsWith('_test'));
    const database = await testDatabase();
    const pool = database.pool;
    await migrate(pool);
    const local = createApp(() => {}, undefined, pool, true).listen(
      0,
      '127.0.0.1',
    );
    const normal = createApp(() => {}, undefined, pool).listen(0, '127.0.0.1');
    await Promise.all([once(local, 'listening'), once(normal, 'listening')]);
    t.after(async () => {
      await Promise.all(
        [local, normal].map(
          (server) =>
            new Promise<void>((resolve) => server.close(() => resolve())),
        ),
      );
      await database.close();
    });
    const base = 'http://127.0.0.1:' + (local.address() as AddressInfo).port;
    const normalBase =
      'http://127.0.0.1:' + (normal.address() as AddressInfo).port;
    const email = 'local-' + randomUUID() + '@example.test';
    const password = 'Abc123';
    const post = (origin: string, path: string, body: unknown) =>
      fetch(origin + '/api/v1/auth/' + path, {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:5181',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    assert.equal(
      (await post(base, 'register', { email, password: '12345' })).status,
      400,
    );
    const register = await post(base, 'register', { email, password });
    assert.equal(register.status, 202);
    assert.deepEqual(await register.json(), {
      ok: true,
      data: {
        nextStep: 'login',
        message: 'Bạn có thể đăng nhập bằng thông tin đã đăng ký.',
      },
    });
    const account = (
      await pool.query(
        'SELECT id,verified_at FROM user_account WHERE email=$1',
        [email],
      )
    ).rows[0];
    assert.equal(account.verified_at, null);
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int n FROM email_challenge WHERE user_id=$1',
          [account.id],
        )
      ).rows[0].n,
      0,
    );
    const duplicate = await post(base, 'register', {
      email,
      password: randomUUID(),
    });
    assert.equal(duplicate.status, 202);
    const login = await post(base, 'login', { email, password });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
    assert.equal(
      (await fetch(base + '/api/v1/auth/me', { headers: { Cookie: cookie } }))
        .status,
      200,
    );
    assert.equal(
      (
        await fetch(base + '/api/v1/auth/admin', {
          headers: { Cookie: cookie },
        })
      ).status,
      403,
    );
    assert.equal(
      (await post(normalBase, 'login', { email, password })).status,
      401,
    );
    assert.equal(
      (
        await fetch(normalBase + '/api/v1/auth/me', {
          headers: { Cookie: cookie },
        })
      ).status,
      401,
    );
  },
);
