import nodemailer from 'nodemailer';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../../src/app.js';
import { migrate } from '../../../src/infrastructure/migrate.js';
import { testDatabase } from '../../helpers/test-database.js';
import { customerService } from '../../../src/modules/identity/services/customer.service.js';
import { IdentityRepository } from '../../../src/modules/identity/repositories/identity.repository.js';

test(
  'customer recovery, account ownership, password/session security and Google identity persistence',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const db = await testDatabase();
    await migrate(db.pool);
    const server = createApp(() => {}, undefined, db.pool, true).listen(
      0,
      '127.0.0.1',
    );
    await once(server, 'listening');
    t.after(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.close();
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/auth/`;
    async function call(path: string, body?: unknown, cookie = '') {
      const response = await fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          Origin: 'http://localhost:5181',
          'Content-Type': 'application/json',
          Cookie: cookie,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return {
        status: response.status,
        data: (
          (await response.json()) as {
            data: {
              message: string;
              challengeId: string;
              display_name: string;
              google: boolean;
            };
          }
        ).data,
        cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '',
      };
    }
    const email = `recovery-${randomUUID()}@example.test`;
    const password = randomUUID(),
      replacement = 'New123';
    const otp = async () => {
      const list = (await (
        await fetch('http://127.0.0.1:8025/api/v1/messages')
      ).json()) as { messages: { ID: string; To: { Address: string }[] }[] };
      const mail = list.messages.find((m: { To: { Address: string }[] }) =>
        m.To.some((to) => to.Address === email),
      );
      assert(mail);
      const detail = (await (
        await fetch('http://127.0.0.1:8025/api/v1/message/' + mail.ID)
      ).json()) as { Text: string };
      return detail.Text.match(/\b\d{6}\b/)![0] as string;
    };
    assert.equal((await call('register', { email, password })).status, 202);
    const session = await call('login', { email, password });
    assert.equal(session.status, 200);
    const id = (
      await db.pool.query('SELECT id FROM user_account WHERE email=$1', [email])
    ).rows[0].id;
    assert.equal((await call('profile')).status, 401);
    assert.equal(
      (
        await call(
          'profile',
          {
            displayName: 'An',
            discoveryPreferences: 'Ẩm thực',
            role: 'local_admin',
          },
          session.cookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await call(
          'profile',
          { displayName: 'An', discoveryPreferences: 'Ẩm thực' },
          session.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (await call('profile', undefined, session.cookie)).data.display_name,
      'An',
    );
    const otherEmail = `other-${randomUUID()}@example.test`;
    await call('register', { email: otherEmail, password });
    const other = await call('login', { email: otherEmail, password });
    assert.equal(
      (await call('profile', undefined, other.cookie)).data.display_name,
      '',
    );
    assert.equal(
      (
        await call(
          'profile',
          { displayName: '', discoveryPreferences: '' },
          session.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await call(
          'password',
          { currentPassword: 'wrong-password', password: replacement },
          session.cookie,
        )
      ).status,
      400,
    );
    const first = await call('recovery', { email });
    const firstCode = await otp();
    const unknown = await call('recovery', {
      email: `absent-${randomUUID()}@example.test`,
    });
    assert.equal(first.status, 202);
    assert.equal(unknown.status, 202);
    assert.equal(first.data.message, unknown.data.message);
    assert.equal(
      (
        await call('verify', {
          challengeId: first.data.challengeId,
          code: firstCode,
        })
      ).status,
      400,
    );
    const second = await call('recovery', { email });
    const code = await otp();
    assert.equal(
      (
        await call('recovery/reset', {
          challengeId: first.data.challengeId,
          code: firstCode,
          password: replacement,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call('recovery/reset', {
          challengeId: second.data.challengeId,
          code: '000000',
          password: replacement,
        })
      ).status,
      400,
    );
    const raced = await Promise.all(
      [1, 2].map(() =>
        call('recovery/reset', {
          challengeId: second.data.challengeId,
          code,
          password: replacement,
        }),
      ),
    );
    assert.deepEqual(raced.map((r) => r.status).sort(), [200, 400]);
    assert.equal((await call('me', undefined, session.cookie)).status, 401);
    assert.equal((await call('login', { email, password })).status, 401);
    const fresh = await call('login', { email, password: replacement });
    assert.equal(fresh.status, 200);
    const finalPassword = 'End123';
    assert.equal(
      (
        await call(
          'password',
          { currentPassword: replacement, password: finalPassword },
          fresh.cookie,
        )
      ).status,
      200,
    );
    assert.equal((await call('me', undefined, fresh.cookie)).status, 401);
    assert.equal(
      (await call('login', { email, password: finalPassword })).status,
      200,
    );
    const expired = await call('recovery', { email });
    await db.pool.query(
      "UPDATE email_challenge SET expires_at=now()-interval '1 second' WHERE id=$1",
      [expired.data.challengeId],
    );
    assert.equal(
      (
        await call('recovery/reset', {
          challengeId: expired.data.challengeId,
          code: await otp(),
          password,
        })
      ).status,
      400,
    );
    const exhausted = await call('recovery', { email });
    const exhaustedCode = await otp();
    for (let i = 0; i < 5; i++)
      assert.equal(
        (
          await call('recovery/reset', {
            challengeId: exhausted.data.challengeId,
            code: '000000',
            password,
          })
        ).status,
        400,
      );
    assert.equal(
      (
        await call('recovery/reset', {
          challengeId: exhausted.data.challengeId,
          code: exhaustedCode,
          password,
        })
      ).status,
      400,
    );
    const stored = await db.pool.query(
      'SELECT password_hash FROM user_account WHERE id=$1',
      [id],
    );
    assert(!stored.rows[0].password_hash.includes(finalPassword));
    assert(
      (
        await db.pool.query(
          "SELECT 1 FROM audit_record WHERE user_id=$1 AND action='password_reset'",
          [id],
        )
      ).rowCount,
    );
    const customer = customerService(new IdentityRepository(db.pool));
    await assert.rejects(
      customer.googleLogin('conflict-' + randomUUID(), email),
    );
    await assert.rejects(
      customer.googleLogin('unverified-' + randomUUID(), otherEmail),
    );
    const sub = 'google-' + randomUUID();
    const googleEmail = `google-${randomUUID()}@example.test`;
    const tokens = await Promise.all([
      customer.googleLogin(sub, googleEmail),
      customer.googleLogin(sub, googleEmail),
    ]);
    assert(tokens.every(Boolean));
    const googleAccount = await db.pool.query(
      'SELECT * FROM user_account WHERE google_sub=$1',
      [sub],
    );
    assert.equal(googleAccount.rowCount, 1);
    assert.equal(googleAccount.rows[0].role, 'traveler');
    assert(googleAccount.rows[0].verified_at);
    assert.equal((await call('providers')).data.google, false);
    assert.equal((await call('google/start')).status, 503);
    const csrf = await fetch(base + 'recovery', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({ email }),
    });
    assert.equal(csrf.status, 403);
    for (let i = 0; i < 8; i++) await call('recovery', { email });
    assert.equal((await call('recovery', { email })).status, 429);
    const transportMock = t.mock.method(nodemailer, 'createTransport', () => ({
      verify: async () => {
        throw new Error('SMTP offline');
      },
    }));
    const offline = customerService(new IdentityRepository(db.pool));
    for (const address of [email, 'absent@example.test'])
      await assert.rejects(offline.requestRecovery({ email: address }), {
        status: 503,
        code: 'EMAIL_UNAVAILABLE',
      });
    transportMock.mock.restore();
  },
);
