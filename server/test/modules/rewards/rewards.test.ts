import { z } from 'zod';
import {
  offersSchema,
  confirmationSchema,
  voucherSchema,
  walletSchema,
  workspaceSchema,
  redeemResultSchema,
  checkedVoucherSchema,
} from '@goease/contracts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../../../src/app.js';
import { migrate } from '../../../src/infrastructure/migrate.js';
import { testDatabase } from '../../helpers/test-database.js';
import {
  fixtureEmail,
  fixturePassword,
  seedRewardFixture,
} from '../../helpers/rewards-fixture.js';

test(
  'W3 verified partner, scoped staff, publication, quota and one-time redemption on PostgreSQL',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const db = await testDatabase();
    t.after(() => db.close());
    await migrate(db.pool);
    await seedRewardFixture(db.pool);
    const server = createApp(
      () => {},
      undefined,
      db.pool,
      false,
      undefined,
      true,
    ).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise<void>((r) => server.close(() => r())));
    const base =
      'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1';
    type Account = { cookie: string; id: string };
    const call = (
      path: string,
      actor?: Account,
      body?: unknown,
      extra?: Record<string, string>,
    ) =>
      fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Origin: 'http://localhost:5181',
          'Content-Type': 'application/json',
          ...(actor
            ? { Cookie: actor.cookie, 'X-GoEase-Expected-Account-Id': actor.id }
            : {}),
          ...extra,
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    async function login(role: string) {
      const r = await call('/auth/login', undefined, {
        email: fixtureEmail(role),
        password: fixturePassword,
      });
      assert.equal(r.status, 200);
      const cookie = r.headers.get('set-cookie')!.split(';')[0]!;
      const me = await fetch(base + '/auth/me', {
        headers: { Cookie: cookie },
      });
      return {
        cookie,
        id: z
          .object({ data: z.object({ id: z.uuid() }) })
          .parse(await me.json()).data.id,
      };
    }
    async function ok<T>(
      schema: z.ZodType<T>,
      path: string,
      actor?: Account,
      body?: unknown,
    ) {
      const res = await call('/rewards/' + path, actor, body);
      const result = await res.json();
      assert.equal(res.status, 200, JSON.stringify(result));
      return z.object({ ok: z.literal(true), data: schema }).parse(result).data;
    }
    const [admin, manager, staff, staff2, traveler, other, outside] =
      (await Promise.all(
        [
          'admin',
          'manager',
          'staff',
          'staff2',
          'traveler',
          'other',
          'outside',
        ].map(login),
      )) as [Account, Account, Account, Account, Account, Account, Account];
    const [live] = await ok(offersSchema, 'offers');
    assert(live);
    const venueId = live.venueId;
    const [pending] = (
      await ok(workspaceSchema, 'workspace', admin)
    ).offers.filter((o: { status: string }) => o.status === 'pending');
    assert(pending);
    await t.test(
      'pending offer, cross-origin, cross-account and privileged actions denied',
      async () => {
        assert.equal((await call('/rewards/wallet')).status, 401);
        assert.equal(
          (await call('/rewards/offers/' + pending.id + '/claim', traveler, {}))
            .status,
          409,
        );
        assert.equal(
          (
            await call(
              '/rewards/offers/' + live.id + '/claim',
              traveler,
              {},
              { Origin: 'https://example.test' },
            )
          ).status,
          403,
        );
        assert.equal(
          (
            await call(
              '/rewards/offers/' + live.id + '/claim',
              traveler,
              {},
              { 'X-GoEase-Expected-Account-Id': other.id },
            )
          ).status,
          409,
        );
        assert.equal(
          (await call('/rewards/partners', manager, {})).status,
          403,
        );
        assert.equal(
          (
            await call('/rewards/offers/' + pending.id + '/review', manager, {
              action: 'publish',
              reason: 'test',
            })
          ).status,
          403,
        );
      },
    );
    let code = '';
    await t.test(
      'simultaneous retries issue one voucher, visible only to its owner',
      async () => {
        const results = await Promise.all(
          [1, 2, 3, 4].map(() =>
            ok(voucherSchema, 'offers/' + live.id + '/claim', traveler, {}),
          ),
        );
        code = results[0]!.code;
        assert.equal(new Set(results.map((r) => r.code)).size, 1);
        assert.equal((await ok(walletSchema, 'wallet', traveler)).length, 1);
        assert.deepEqual(await ok(walletSchema, 'wallet', other), []);
      },
    );
    await t.test(
      'right venue, one receipt across concurrent staff and retry after lost response',
      async () => {
        const outsideVenue = (await ok(workspaceSchema, 'workspace', outside))
          .assignments[0]!.venueId;
        assert.equal(
          (
            await call('/rewards/vouchers/check', outside, {
              venueId: outsideVenue,
              code,
            })
          ).status,
          409,
        );
        assert.equal(
          (
            await call('/rewards/redemptions', outside, {
              venueId,
              code,
              operationId: randomUUID(),
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await ok(redeemResultSchema, 'redemptions', outside, {
              venueId: outsideVenue,
              code,
              operationId: randomUUID(),
            })
          ).outcome,
          'unavailable',
        );
        assert.equal(
          (
            await ok(checkedVoucherSchema, 'vouchers/check', staff, {
              venueId,
              code,
            })
          ).title,
          live.title,
        );
        const actors = [staff, staff2],
          operations = actors.map(() => ({
            venueId,
            code,
            operationId: randomUUID(),
          }));
        const results = await Promise.all(
          actors.map((a, i) =>
            ok(redeemResultSchema, 'redemptions', a, operations[i]),
          ),
        );
        assert.deepEqual(results.map((r) => r.outcome).sort(), [
          'already_used',
          'redeemed',
        ]);
        const win = results.findIndex((r) => r.outcome === 'redeemed');
        assert.deepEqual(
          await ok(
            redeemResultSchema,
            'redemptions',
            actors[win],
            operations[win],
          ),
          results[win],
        );
        const receiptPath =
          'venues/' + venueId + '/redemptions/' + operations[win]!.operationId;
        assert.deepEqual(
          await ok(redeemResultSchema, receiptPath, actors[win]),
          results[win],
        );
        assert.equal(
          (await call('/rewards/' + receiptPath, actors[1 - win])).status,
          404,
        );
        assert.equal(
          (
            await call('/rewards/redemptions', actors[win], {
              ...operations[win],
              code: '0000000000000000',
            })
          ).status,
          409,
        );
        assert.equal(
          (await ok(walletSchema, 'wallet', traveler))[0]!.status,
          'redeemed',
        );
        assert.equal(
          (await ok(workspaceSchema, 'workspace', manager)).history.length,
          2,
        );
      },
    );
    await t.test(
      'verified onboarding, invite bound to email, immediate staff deactivation',
      async () => {
        const venue = (
          await ok(confirmationSchema, 'partners', admin, {
            partner: 'TEST',
            venue: 'TEST B',
            managerEmail: fixtureEmail('other'),
            quota: 1,
          })
        ).id;
        const invite = (await ok(workspaceSchema, 'workspace', other))
          .invitations[0]!.id;
        assert.equal(
          (await call('/rewards/invitations/' + invite + '/accept', staff, {}))
            .status,
          403,
        );
        await ok(
          confirmationSchema,
          'invitations/' + invite + '/accept',
          other,
          {},
        );
        const staffId = (
          await ok(confirmationSchema, 'staff', other, {
            venueId: venue,
            email: fixtureEmail('staff2'),
          })
        ).id;
        await ok(
          confirmationSchema,
          'invitations/' + staffId + '/accept',
          staff2,
          {},
        );
        assert.equal(
          (await call('/rewards/staff/' + staffId + '/disable', manager, {}))
            .status,
          403,
        );
        await ok(
          confirmationSchema,
          'staff/' + staffId + '/disable',
          other,
          {},
        );
        assert.equal(
          (
            await call('/rewards/redemptions', staff2, {
              venueId: venue,
              code,
              operationId: randomUUID(),
            })
          ).status,
          403,
        );
        // Two offers compete for the last voucher allocated to the new merchant.
        const input = {
          venueId: venue,
          title: 'Workshop',
          benefit: 'Quà mẫu',
          conditions: 'Một lượt',
          sponsor: 'Fixture',
          quota: 6,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 86400000).toISOString(),
        };
        const first = await ok(confirmationSchema, 'offers', other, input),
          second = await ok(confirmationSchema, 'offers', other, {
            ...input,
            title: 'Workshop 2',
          });
        for (const { id } of [first, second])
          await ok(confirmationSchema, 'offers/' + id + '/review', admin, {
            action: 'publish',
            reason: 'Test',
          });
        const attempts = await Promise.all([
          call('/rewards/offers/' + first.id + '/claim', traveler, {}),
          call('/rewards/offers/' + second.id + '/claim', other, {}),
        ]);
        assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
      },
    );
    await t.test(
      'a single available offer unit survives competing accounts',
      async () => {
        const term = await ok(confirmationSchema, 'offers', manager, {
          venueId,
          title: 'Lượt cuối',
          benefit: 'Quà mẫu',
          conditions: 'Một lượt',
          sponsor: 'Fixture',
          quota: 1,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 86400000).toISOString(),
        });
        await ok(confirmationSchema, 'offers/' + term.id + '/review', admin, {
          action: 'publish',
          reason: 'Test',
        });
        const replies = await Promise.all(
          [traveler, other, staff].map((a) =>
            call('/rewards/offers/' + term.id + '/claim', a, {}),
          ),
        );
        assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409, 409]);
        assert.equal(
          (await ok(offersSchema, 'offers')).find(
            (o: { id: string }) => o.id === term.id,
          )!.remaining,
          0,
        );
      },
    );
    await t.test(
      'new terms need review, issued terms survive replacement and pause; expiry checked on server',
      async () => {
        const original = await ok(
          voucherSchema,
          'offers/' + live.id + '/claim',
          other,
          {},
        );
        const changed = await ok(confirmationSchema, 'offers', manager, {
          venueId,
          previousId: live.id,
          title: 'Version 2',
          benefit: 'Khác',
          conditions: 'Khác',
          sponsor: 'Fixture',
          quota: 2,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 86400000).toISOString(),
        });
        assert.equal(
          (await ok(offersSchema, 'offers')).some(
            (x: { id: string }) => x.id === changed.id,
          ),
          false,
        );
        await ok(
          confirmationSchema,
          'offers/' + changed.id + '/review',
          admin,
          {
            action: 'publish',
            reason: 'Test',
          },
        );
        assert.deepEqual(
          await ok(voucherSchema, 'offers/' + changed.id + '/claim', other, {}),
          original,
        );
        assert.equal(
          (await call('/rewards/offers/' + changed.id + '/claim', staff, {}))
            .status,
          409,
        );
        await ok(
          confirmationSchema,
          'offers/' + changed.id + '/review',
          admin,
          {
            action: 'pause',
            reason: 'Test',
          },
        );
        assert.equal(
          (await ok(offersSchema, 'offers')).some(
            (x: { id: string }) => x.id === changed.id,
          ),
          false,
        );
        assert.equal(
          (
            await ok(checkedVoucherSchema, 'vouchers/check', staff, {
              venueId,
              code: original.code,
            })
          ).title,
          live.title,
        );
        await db.pool.query(
          "UPDATE reward_offer SET starts_at=now()-interval '2 days',ends_at=now()-interval '1 day' WHERE id=$1",
          [live.id],
        );
        assert.equal(
          (
            await ok(redeemResultSchema, 'redemptions', staff, {
              venueId,
              code: original.code,
              operationId: randomUUID(),
            })
          ).outcome,
          'expired',
        );
        assert.equal(
          (await ok(walletSchema, 'wallet', other)).find(
            (v: { code: string }) => v.code === original.code,
          )!.status,
          'expired',
        );
      },
    );
  },
);
