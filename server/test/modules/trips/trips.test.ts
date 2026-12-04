import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import {
  outingExpectedAccountHeader,
  publicTripResponseSchema,
  tripInvitationResponseSchema,
  tripListResponseSchema,
  tripResponseSchema,
  tripWriteSchema,
} from '@goease/contracts';
import { createApp } from '../../../src/app.js';
import { migrate } from '../../../src/infrastructure/migrate.js';
import { seedDiscovery } from '../../../src/modules/discovery/seeds/discovery.seed.js';
import { hashSecret } from '../../../src/modules/identity/security/identity.crypto.js';
import { testDatabase } from '../../helpers/test-database.js';

test('Trip contract accepts leap days and rejects invalid dates, overflow, duplicate stops and unsupported times', () => {
  const valid = {
    title: 'TEST FIXTURE',
    startDate: '2028-02-29',
    days: [[], []],
  };
  assert(tripWriteSchema.safeParse(valid).success);
  for (const startDate of [
    'not-a-date',
    '2026-02-29',
    '0000-01-01',
    '9999-12-31',
  ])
    assert.equal(
      tripWriteSchema.safeParse({ ...valid, startDate }).success,
      false,
    );
  const stop = { catalogItemId: randomUUID(), time: '09:30' };
  for (const days of [
    [[stop]],
    [[stop, stop], []],
    [[{ ...stop, time: '24:00' }], []],
    Array.from({ length: 15 }, () => []),
  ])
    assert.equal(tripWriteSchema.safeParse({ ...valid, days }).success, false);
});

test(
  'Trip revisions, opt-in live invitations and tenant boundaries with PostgreSQL',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const db = await testDatabase();
    t.after(() => db.close());
    await migrate(db.pool);
    await seedDiscovery(db.pool);
    const [first, second] = (
      await db.pool.query(
        "SELECT id FROM catalog_item WHERE publication_status='published' ORDER BY id LIMIT 2",
      )
    ).rows;
    assert(first && second);
    const ownerId = randomUUID();
    const otherId = randomUUID();
    const password = 'TripFixture!2026';
    await db.pool.query(
      `INSERT INTO user_account(id,email,password_hash,role,verified_at,display_name)
     VALUES($1,'trip-owner@example.test',$3,'traveler',now(),'PRIVATE OWNER'),
           ($2,'trip-other@example.test',$3,'traveler',now(),'OTHER OWNER')`,
      [ownerId, otherId, await hashSecret(password)],
    );
    const logs: string[] = [];
    const server = createApp(
      (...args) => {
        logs.push(JSON.stringify(args));
      },
      undefined,
      db.pool,
      false,
      randomBytes(32),
    ).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(
      () =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeIdleConnections();
        }),
    );
    const origin = 'http://localhost:5181';
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
    const call = (
      path: string,
      method = 'GET',
      body?: unknown,
      headers: Record<string, string> = {},
    ) =>
      fetch(base + path, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          ...headers,
        },
      });
    async function login(email: string) {
      const reply = await call('/auth/login', 'POST', { email, password });
      assert.equal(reply.status, 200);
      return reply.headers.get('set-cookie')!.split(';')[0]!;
    }
    const owner = {
      Cookie: await login('trip-owner@example.test'),
      [outingExpectedAccountHeader]: ownerId,
    };
    const other = {
      Cookie: await login('trip-other@example.test'),
      [outingExpectedAccountHeader]: otherId,
    };
    const trip = {
      title: 'TEST FIXTURE · Hai ngày',
      startDate: '2028-02-29',
      days: [
        [
          { catalogItemId: first.id, time: '08:30' },
          { catalogItemId: second.id, time: null },
        ],
        [],
      ],
    };
    const requestId = randomUUID();
    const create = { requestId, trip };
    assert.equal((await call('/trips', 'POST', create)).status, 401);
    assert.equal(
      (
        await call('/trips', 'POST', create, {
          ...owner,
          Origin: 'https://example.test',
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await call('/trips', 'POST', create, {
          ...owner,
          [outingExpectedAccountHeader]: otherId,
        })
      ).status,
      409,
    );
    const [a, b] = await Promise.all([
      call('/trips', 'POST', create, owner),
      call('/trips', 'POST', create, owner),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    const saved = tripResponseSchema.parse(await a.json()).data;
    assert.equal(tripResponseSchema.parse(await b.json()).data.id, saved.id);
    assert.equal(saved.invitation, null);
    const path = `/trips/${saved.id}`;
    const sharePath = path + '/invitation';
    assert.equal((await call(path, 'GET', undefined, other)).status, 404);
    assert.equal(
      (await call(path, 'PUT', { version: 1, trip }, other)).status,
      404,
    );
    assert.equal(
      (
        await call(
          sharePath,
          'PUT',
          { version: 1, expectedShareId: null },
          other,
        )
      ).status,
      404,
    );
    const list = tripListResponseSchema.parse(
      await (await call('/trips', 'GET', undefined, owner)).json(),
    ).data;
    assert.deepEqual(
      list.items.map((row) => row.id),
      [saved.id],
    );
    assert.equal(
      (await db.pool.query('SELECT count(*)::int AS n FROM share_link')).rows[0]
        .n,
      0,
    );
    const grantRequest = { version: 1, expectedShareId: null };
    const invitations = await Promise.all(
      Array.from({ length: 4 }, () =>
        call(sharePath, 'PUT', grantRequest, owner),
      ),
    );
    const grants = await Promise.all(
      invitations.map(async (response) => {
        assert.equal(response.status, 200);
        return tripInvitationResponseSchema.parse(await response.json()).data;
      }),
    );
    const grant = grants[0]!;
    assert(grants.every((value) => value.sharePath === grant.sharePath));
    const token = grant.sharePath.split('#')[1]!;
    const read = (bearer = token) =>
      call('/shared/trips/invitation', 'GET', undefined, {
        Authorization: 'Bearer ' + bearer,
      });
    const responded = await read();
    assert.equal(responded.headers.get('cache-control'), 'no-store');
    assert.equal(responded.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(responded.headers.get('x-robots-tag'), 'noindex, nofollow');
    const original = publicTripResponseSchema.parse(
      await responded.json(),
    ).data;
    assert.deepEqual(
      original.days[0]!.map((stop) => stop.catalog?.id),
      [first.id, second.id],
    );
    assert(!JSON.stringify(original).includes(ownerId));
    assert(!JSON.stringify(original).includes('requestHash'));
    assert.equal(
      (
        await call('/shared/outings/invitation', 'GET', undefined, {
          Authorization: 'Bearer ' + token,
        })
      ).status,
      404,
    );
    assert.equal((await call('/shared/trips/invitation')).status, 404);

    const updated = {
      ...trip,
      title: 'TEST FIXTURE · Chuyến đã cập nhật',
      days: [[], [...trip.days[0]!].reverse()],
    };
    const responses = await Promise.all(
      Array.from({ length: 2 }, () =>
        call(path, 'PUT', { version: saved.version, trip: updated }, owner),
      ),
    );
    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [200, 409],
    );
    const next = tripResponseSchema.parse(
      await (await call(path, 'GET', undefined, owner)).json(),
    ).data;
    assert.equal(next.version, 2);
    const publicNext = publicTripResponseSchema.parse(
      await (await read()).json(),
    ).data;
    assert.equal(publicNext.title, updated.title);
    assert.deepEqual(
      publicNext.days[1]!.map((stop) => stop.catalog?.id),
      [second.id, first.id],
    );
    const recovered = tripInvitationResponseSchema.parse(
      await (
        await call(
          sharePath,
          'PUT',
          { version: 2, expectedShareId: grant.id },
          owner,
        )
      ).json(),
    ).data;
    assert.equal(recovered.sharePath, grant.sharePath);

    await db.pool.query(
      "UPDATE catalog_item SET publication_status='draft' WHERE id=$1",
      [first.id],
    );
    const withdrawn = publicTripResponseSchema.parse(
      await (await read()).json(),
    ).data;
    assert.deepEqual(withdrawn.days[1]![1], { time: null, catalog: null });
    const expiresAt = new Date(Date.now() + 3600000).toISOString();
    assert.equal(
      (await call(sharePath + '/' + grant.id, 'PATCH', { expiresAt }, other))
        .status,
      404,
    );
    assert.equal(
      (await call(sharePath + '/' + grant.id, 'PATCH', { expiresAt }, owner))
        .status,
      200,
    );
    assert.equal(
      (await call(sharePath + '/' + grant.id, 'DELETE', {}, other)).status,
      404,
    );
    assert.equal(
      (await call(sharePath + '/' + grant.id, 'DELETE', {}, owner)).status,
      200,
    );
    assert.equal((await read()).status, 404);
    assert.equal(
      (
        await call(
          sharePath,
          'PUT',
          { version: 2, expectedShareId: grant.id },
          owner,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await call(
          sharePath,
          'PUT',
          { version: 2, expectedShareId: null },
          owner,
        )
      ).status,
      409,
    );
    const finalTrip = {
      ...updated,
      days: [[], [{ catalogItemId: second.id, time: null }]],
    };
    assert.equal(
      (await call(path, 'PUT', { version: 2, trip: finalTrip }, owner)).status,
      200,
    );
    const replacement = tripInvitationResponseSchema.parse(
      await (
        await call(
          sharePath,
          'PUT',
          { version: 3, expectedShareId: null },
          owner,
        )
      ).json(),
    ).data;
    assert.notEqual(replacement.sharePath, grant.sharePath);
    const replacementToken = replacement.sharePath.split('#')[1]!;
    await db.pool.query(
      "UPDATE share_link SET created_at=now()-interval '2 days',expires_at=now()-interval '1 second' WHERE id=$1",
      [replacement.id],
    );
    assert.equal((await read(replacementToken)).status, 404);
    const last = tripInvitationResponseSchema.parse(
      await (
        await call(
          sharePath,
          'PUT',
          { version: 3, expectedShareId: null },
          owner,
        )
      ).json(),
    ).data;
    assert.equal(
      (await call(path, 'DELETE', { version: 3 }, owner)).status,
      200,
    );
    assert.equal((await read(last.sharePath.split('#')[1]!)).status, 404);
    assert.equal((await call('/trips', 'POST', create, owner)).status, 404);
    assert.equal(
      (
        await db.pool.query(
          'SELECT count(*)::int AS n FROM trip_revision WHERE trip_id=$1',
          [saved.id],
        )
      ).rows[0].n,
      3,
    );
    assert(
      !logs.some(
        (log) => log.includes(token) || log.includes(replacementToken),
      ),
    );
  },
);
