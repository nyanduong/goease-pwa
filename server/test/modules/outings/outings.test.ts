import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import {
  adminCatalogItemResponseSchema,
  apiErrorSchema,
  outingCreateResponseSchema,
  outingDeleteResponseSchema,
  outingExpectedAccountHeader,
  outingInvitationExpiryResponseSchema,
  outingInvitationStatusResponseSchema,
  outingListResponseSchema,
  outingResponseSchema,
  outingShareCreateResponseSchema,
  outingShareListResponseSchema,
  outingShareRevokeResponseSchema,
  publicOutingResponseSchema,
  publicOutingInvitationResponseSchema,
  type AdminCatalogItem,
  type CatalogWrite,
  type Outing,
  type OutingWrite,
} from '@goease/contracts';
import { createApp } from '../../../src/app.js';
import { migrate } from '../../../src/infrastructure/migrate.js';
import { hashSecret } from '../../../src/modules/identity/security/identity.crypto.js';
import { testDatabase } from '../../helpers/test-database.js';

type HttpResult = {
  status: number;
  body: unknown;
  cookie: string;
  requestId: string | null;
  cacheControl: string | null;
};

function expectError(result: HttpResult, status: number, code?: string) {
  assert.equal(result.status, status, JSON.stringify(result.body));
  const error = apiErrorSchema.parse(result.body).error;
  if (code) assert.equal(error.code, code);
  return error;
}

test(
  'Outings persist and share safely with real PostgreSQL, Discovery and Identity sessions',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const database = await testDatabase();
    t.after(() => database.close());
    const pool = database.pool;
    await migrate(pool);
    const invitationKey = randomBytes(32);
    const logEntries: string[] = [];
    const server = createApp(
      (...args) => {
        logEntries.push(JSON.stringify(args));
      },
      async () => {
        await pool.query('SELECT 1');
      },
      pool,
      false,
      invitationKey,
    ).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(
      () =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeIdleConnections();
        }),
    );
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
    async function request(
      path: string,
      method = 'GET',
      body?: unknown,
      cookie = '',
      origin = 'http://localhost:5181',
      contentType = 'application/json',
      expectedAccountId?: string | null,
    ): Promise<HttpResult> {
      // Existing authenticated create callers use their fixture account. An
      // explicit override tests mismatches; null deliberately omits the header.
      const expectedAccount =
        expectedAccountId === undefined &&
        path === '/outings' &&
        method === 'POST'
          ? cookie === owner
            ? ownerId
            : cookie === other
              ? otherId
              : cookie === admin
                ? adminId
                : null
          : expectedAccountId;
      const response = await fetch(base + path, {
        method,
        headers: {
          'Content-Type': contentType,
          Origin: origin,
          Cookie: cookie,
          'X-Request-Id': '11111111-1111-4111-8111-111111111111',
          ...(expectedAccount == null
            ? {}
            : { [outingExpectedAccountHeader]: expectedAccount }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return {
        status: response.status,
        body: (await response.json()) as unknown,
        cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '',
        requestId: response.headers.get('x-request-id'),
        cacheControl: response.headers.get('cache-control'),
      };
    }
    async function openInvitation(token: string): Promise<HttpResult> {
      const response = await fetch(base + '/shared/outings/invitation', {
        headers: { Authorization: 'Bearer ' + token },
      });
      return {
        status: response.status,
        body: await response.json(),
        cookie: '',
        requestId: response.headers.get('x-request-id'),
        cacheControl: response.headers.get('cache-control'),
      };
    }
    const ownerId = randomUUID();
    const otherId = randomUUID();
    const adminId = randomUUID();
    const password = 'OutingsFixture1234';
    const passwordHash = await hashSecret(password);
    await pool.query(
      `INSERT INTO user_account(id,email,password_hash,role,verified_at,display_name)
       VALUES ($1,'outing-owner@example.test',$4,'traveler',now(),'PRIVATE OWNER NAME'),
              ($2,'outing-other@example.test',$4,'traveler',now(),'OTHER PRIVATE NAME'),
              ($3,'outing-admin@example.test',$4,'local_admin',now(),'PRIVATE ADMIN NAME')`,
      [ownerId, otherId, adminId, passwordHash],
    );
    async function login(email: string) {
      const result = await request('/auth/login', 'POST', { email, password });
      assert.equal(result.status, 200, JSON.stringify(result.body));
      assert(result.cookie);
      return result.cookie;
    }
    const owner = await login('outing-owner@example.test');
    const other = await login('outing-other@example.test');
    const admin = await login('outing-admin@example.test');

    function catalogFixture(index: number): CatalogWrite {
      const common: CatalogWrite = {
        kind: 'place',
        slug: `outing-test-fixture-${index}`,
        title: `TEST FIXTURE OUTING ${index}`,
        summary: 'Synthetic fixture used only in an isolated test database.',
        description:
          'Not a real listing; this fixture is never application seed data.',
        areaCode: 'can-tho',
        categoryCodes: ['song-nuoc'],
        audienceCodes: [],
        address: null,
        location: null,
        price: {
          status: 'unknown',
          min: null,
          max: null,
          currency: 'VND',
          note: null,
        },
        schedule: { status: 'unknown', summary: null, windows: [] },
        website: null,
        phone: null,
        images: [],
        place: { accessInformation: null },
        experience: null,
        event: null,
      };
      if (index === 4) {
        common.kind = 'experience';
        common.place = null;
        common.experience = {
          placeId: null,
          organizer: null,
          conditions: null,
        };
      }
      if (index === 5) {
        common.kind = 'event';
        common.place = null;
        common.event = {
          placeId: null,
          experienceId: null,
          organizer: null,
          conditions: null,
          startsAt: new Date(Date.now() + 86_400_000).toISOString(),
          endsAt: new Date(Date.now() + 90_000_000).toISOString(),
          timeZone: 'Asia/Ho_Chi_Minh',
          status: 'scheduled',
        };
      }
      return common;
    }
    async function catalogAction(
      item: AdminCatalogItem,
      action: 'verify' | 'publish' | 'unpublish',
    ) {
      const result = await request(
        `/admin/catalog/items/${item.id}/${action}`,
        'POST',
        {
          version: item.version,
          reason: 'Synthetic Outings integration test fixture.',
        },
        admin,
      );
      assert.equal(result.status, 200, JSON.stringify(result.body));
      return adminCatalogItemResponseSchema.parse(result.body).data;
    }
    const catalog: AdminCatalogItem[] = [];
    for (let i = 0; i < 6; i++) {
      let result = await request(
        '/admin/catalog/items',
        'POST',
        catalogFixture(i),
        admin,
      );
      assert.equal(result.status, 201, JSON.stringify(result.body));
      let item = adminCatalogItemResponseSchema.parse(result.body).data;
      result = await request(
        `/admin/catalog/items/${item.id}/sources`,
        'POST',
        {
          version: item.version,
          label: 'TEST FIXTURE SOURCE',
          url: `https://example.test/outing-fixture/${i}`,
          rights: 'permitted',
          rightsBasis: 'Synthetic test fixture permission only.',
          observedAt: '2026-01-01T00:00:00Z',
          scopes: ['content', 'schedule'],
          outcome: 'confirmed',
          reviewNote: 'PRIVATE CATALOG REVIEW NOTE',
        },
        admin,
      );
      assert.equal(result.status, 201, JSON.stringify(result.body));
      item = adminCatalogItemResponseSchema.parse(result.body).data;
      catalog.push(
        await catalogAction(await catalogAction(item, 'verify'), 'publish'),
      );
    }
    const write = (
      indices: number[] = [0],
      status: OutingWrite['status'] = 'ready',
    ): OutingWrite => ({
      title: 'Kèo kiểm thử',
      proposedTime: '2026-12-12T10:00:00+07:00',
      status,
      items: indices.map((index) => ({
        catalogItemId: catalog[index]!.id,
        note: `PRIVATE NOTE ${index}`,
      })),
    });
    const fromOuting = (outing: Outing): OutingWrite => ({
      title: outing.title,
      proposedTime: outing.proposedTime,
      status: outing.status,
      items: outing.items.map(({ catalogItemId, note }) => ({
        catalogItemId,
        note,
      })),
    });
    async function create(
      outing = write(),
      clientRequestId = randomUUID(),
      cookie = owner,
    ) {
      const result = await request(
        '/outings',
        'POST',
        { clientRequestId, outing },
        cookie,
      );
      assert.equal(result.status, 201, JSON.stringify(result.body));
      const data = outingCreateResponseSchema.parse(result.body).data;
      assert.equal(data.replayed, false);
      return { ...data, clientRequestId, requestId: result.requestId };
    }
    async function detail(id: string, cookie = owner) {
      const result = await request(`/outings/${id}`, 'GET', undefined, cookie);
      assert.equal(result.status, 200, JSON.stringify(result.body));
      return outingResponseSchema.parse(result.body).data;
    }
    async function update(outing: Outing, next: OutingWrite) {
      const result = await request(
        `/outings/${outing.id}`,
        'PUT',
        { version: outing.version, outing: next },
        owner,
      );
      assert.equal(result.status, 200, JSON.stringify(result.body));
      return outingResponseSchema.parse(result.body).data;
    }
    async function share(outing: Outing) {
      const result = await request(
        `/outings/${outing.id}/share-links`,
        'POST',
        {
          version: outing.version,
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
        owner,
      );
      assert.equal(result.status, 201, JSON.stringify(result.body));
      const data = outingShareCreateResponseSchema.parse(result.body).data;
      assert.equal(data.sharePath, '/chia-se/keo/' + data.token);
      return data;
    }

    await t.test(
      'Owner persistence, ordering, 0/1/5 limits and account list pagination',
      async () => {
        const empty = (await create(write([], 'draft'))).outing;
        assert.equal(empty.items.length, 0);
        assert.equal(empty.status, 'draft');
        let one = (await create(write([0]))).outing;
        assert.equal(one.items.length, 1);
        assert.equal(one.items[0]!.position, 1);
        assert.equal(one.items[0]!.availability, 'available');
        assert.equal(one.items[0]!.catalog!.id, catalog[0]!.id);
        const five = (await create(write([0, 1, 2, 4, 5]))).outing;
        assert.equal(five.items.length, 5);
        assert.deepEqual(
          five.items.map((item) => item.catalog!.kind),
          ['place', 'place', 'place', 'experience', 'event'],
        );
        const reordering = fromOuting(five);
        reordering.title = 'Đã đổi tên';
        reordering.proposedTime = null;
        reordering.items = reordering.items.reverse().slice(0, 3);
        const reordered = await update(five, reordering);
        assert.equal(reordered.version, five.version + 1);
        const reopened = await detail(five.id);
        assert.equal(reopened.title, 'Đã đổi tên');
        assert.equal(reopened.proposedTime, null);
        assert.deepEqual(
          reopened.items.map((item) => item.position),
          [1, 2, 3],
        );
        assert.deepEqual(
          reopened.items.map((item) => item.catalogItemId),
          reordering.items.map((item) => item.catalogItemId),
        );
        assert.deepEqual(
          reopened.items.map((item) => item.note),
          reordering.items.map((item) => item.note),
        );
        one = await update(one, write([], 'draft'));
        assert.equal((await detail(one.id)).items.length, 0);
        const first = outingListResponseSchema.parse(
          (await request('/outings?page=1&pageSize=2', 'GET', undefined, owner))
            .body,
        ).data;
        const second = outingListResponseSchema.parse(
          (await request('/outings?page=2&pageSize=2', 'GET', undefined, owner))
            .body,
        ).data;
        assert.equal(first.total, 3);
        assert.equal(first.items.length, 2);
        assert.equal(first.hasNextPage, true);
        assert.equal(second.items.length, 1);
        assert.equal(second.hasNextPage, false);
        assert.equal(
          new Set([...first.items, ...second.items].map((item) => item.id))
            .size,
          3,
        );
        const drafts = outingListResponseSchema.parse(
          (await request('/outings?status=draft', 'GET', undefined, owner))
            .body,
        ).data;
        assert.equal(drafts.total, 2);
        assert(drafts.items.every((item) => item.status === 'draft'));
        assert.equal(
          outingListResponseSchema.parse(
            (await request('/outings', 'GET', undefined, other)).body,
          ).data.total,
          0,
        );
      },
    );

    await t.test(
      'Strict validation rejects invalid inputs, duplicates, foreign owner fields and incomplete ready outings',
      async () => {
        for (const outing of [
          write([], 'ready'),
          write([0, 1, 2, 3, 4, 5]),
          write([0, 0]),
          {
            ...write(),
            items: [
              { catalogItemId: catalog[0]!.id, note: null },
              { catalogItemId: catalog[0]!.id.toUpperCase(), note: null },
            ],
          },
          { ...write(), title: '' },
          { ...write(), title: 'x'.repeat(121) },
          { ...write(), title: '   ' },
          { ...write(), status: 'published' },
          { ...write(), proposedTime: 'next Sunday' },
          { ...write(), proposedTime: '2026-12-12T10:00:00' },
          { ...write(), proposedTime: '9999-12-31T23:59:59-01:00' },
          { ...write(), proposedTime: '0000-01-01T00:00:00+01:00' },
          { ...write(), proposedTime: '0000-06-01T00:00:00Z' },
          { ...write(), ownerId: otherId },
          {
            ...write(),
            items: [{ catalogItemId: catalog[0]!.id, note: 'x'.repeat(501) }],
          },
          { ...write(), items: [{ catalogItemId: 'invalid', note: null }] },
          {
            ...write(),
            items: [{ catalogItemId: catalog[0]!.id, note: null, position: 1 }],
          },
        ]) {
          expectError(
            await request(
              '/outings',
              'POST',
              { clientRequestId: randomUUID(), outing },
              owner,
            ),
            400,
            'INVALID_INPUT',
          );
        }
        expectError(
          await request(
            '/outings',
            'POST',
            { clientRequestId: 'bad', outing: write() },
            owner,
          ),
          400,
        );
        expectError(
          await request(
            '/outings',
            'POST',
            { clientRequestId: randomUUID(), outing: write(), ownerId },
            owner,
          ),
          400,
        );
        for (const query of [
          'page=0',
          'pageSize=51',
          'page=1&page=2',
          'status=shared',
          'ownerId=' + ownerId,
        ])
          expectError(
            await request('/outings?' + query, 'GET', undefined, owner),
            400,
          );
        expectError(
          await request('/outings/not-a-uuid', 'GET', undefined, owner),
          400,
        );
        const draft = (await create(write([], 'draft'))).outing;
        expectError(
          await request(
            `/outings/${draft.id}`,
            'PUT',
            { version: draft.version, outing: write([], 'ready') },
            owner,
          ),
          400,
        );
        expectError(
          await request(
            `/outings/${draft.id}`,
            'PUT',
            { version: 0, outing: write() },
            owner,
          ),
          400,
        );
        expectError(
          await request(
            `/outings/${draft.id}`,
            'DELETE',
            { version: draft.version, ownerId },
            owner,
          ),
          400,
        );
        expectError(
          await request(
            `/outings/${draft.id}/share-links`,
            'POST',
            {
              version: draft.version,
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            },
            owner,
          ),
          409,
          'OUTING_INCOMPLETE',
        );
        const ready = (await create()).outing;
        for (const body of [
          { version: ready.version },
          { version: ready.version, expiresAt: null },
          { version: ready.version, expiresAt: '2020-01-01T00:00:00Z' },
          { version: ready.version, expiresAt: '2026-12-12T10:00:00' },
          { version: ready.version, expiresAt: '9999-12-31T23:59:59-01:00' },
          {
            version: ready.version,
            expiresAt: '2090-01-01T00:00:00Z',
            ownerId,
          },
        ])
          expectError(
            await request(
              `/outings/${ready.id}/share-links`,
              'POST',
              body,
              owner,
            ),
            400,
          );
      },
    );

    await t.test(
      'Authentication, role, origin and ownership are enforced for every private endpoint',
      async () => {
        const outing = (await create()).outing;
        const link = await share(outing);
        const operations: [string, string, unknown?][] = [
          ['/outings', 'GET'],
          [
            '/outings',
            'POST',
            { clientRequestId: randomUUID(), outing: write() },
          ],
          [`/outings/${outing.id}`, 'GET'],
          [
            `/outings/${outing.id}`,
            'PUT',
            { version: outing.version, outing: write() },
          ],
          [`/outings/${outing.id}`, 'DELETE', { version: outing.version }],
          [`/outings/${outing.id}/share-links`, 'GET'],
          [`/outings/${outing.id}/invitation`, 'GET'],
          [
            `/outings/${outing.id}/invitation`,
            'PUT',
            { version: outing.version },
          ],
          [
            `/outings/${outing.id}/invitation/${link.share.id}`,
            'PATCH',
            { expiresAt: new Date(Date.now() + 60000).toISOString() },
          ],
          [
            `/outings/${outing.id}/share-links`,
            'POST',
            {
              version: outing.version,
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            },
          ],
          [`/outings/${outing.id}/share-links/${link.share.id}`, 'DELETE', {}],
        ];
        for (const [path, method, body] of operations) {
          expectError(await request(path, method, body), 401);
          expectError(await request(path, method, body, admin), 403);
          if (path !== '/outings')
            expectError(
              await request(path, method, body, other),
              404,
              'NOT_FOUND',
            );
          if (method !== 'GET') {
            expectError(
              await request(
                path,
                method,
                body,
                owner,
                'https://attacker.example',
              ),
              403,
              'INVALID_ORIGIN',
            );
            expectError(
              await request(
                path,
                method,
                body,
                owner,
                'http://localhost:5181',
                'text/plain',
              ),
              403,
            );
          }
        }
        const different = (await create(write([1]), randomUUID(), other))
          .outing;
        expectError(
          await request(
            `/outings/${different.id}/share-links/${link.share.id}`,
            'DELETE',
            {},
            other,
          ),
          404,
        );
        expectError(
          await request(
            `/outings/${outing.id}/share-links/${randomUUID()}`,
            'DELETE',
            {},
            owner,
          ),
          404,
        );
        expectError(
          await request(
            `/outings/${outing.id}/share-links/${link.share.id}`,
            'DELETE',
            { ownerId },
            owner,
          ),
          400,
        );
        assert.equal(
          (await request('/shared/outings/' + link.token)).status,
          200,
        );
        assert.deepEqual(await detail(outing.id), outing);
      },
    );

    await t.test(
      'Create requires the expected account before writing or replaying a receipt',
      async () => {
        const payload = { clientRequestId: randomUUID(), outing: write() };
        const matching = await request(
          '/outings',
          'POST',
          payload,
          owner,
          undefined,
          undefined,
          ownerId.toUpperCase(),
        );
        assert.equal(matching.status, 201, JSON.stringify(matching.body));
        const created = outingCreateResponseSchema.parse(matching.body).data;
        assert.equal(created.replayed, false);
        const replay = await request(
          '/outings',
          'POST',
          payload,
          owner,
          undefined,
          undefined,
          ownerId,
        );
        assert.equal(replay.status, 200, JSON.stringify(replay.body));
        assert.deepEqual(outingCreateResponseSchema.parse(replay.body).data, {
          outing: created.outing,
          replayed: true,
        });

        const counts = async () =>
          (
            await pool.query(
              'SELECT (SELECT count(*)::int FROM outing) AS outings,(SELECT count(*)::int FROM outing_item) AS items,(SELECT count(*)::int FROM outing_audit) AS audits',
            )
          ).rows[0];
        const beforeRejected = await counts();
        for (const [cookie, expected] of [
          [other, ownerId],
          [owner, otherId],
        ] as const) {
          const error = expectError(
            await request(
              '/outings',
              'POST',
              payload,
              cookie,
              undefined,
              undefined,
              expected,
            ),
            409,
            'ACCOUNT_CONTEXT_CHANGED',
          );
          assert(!error.message.includes(ownerId));
          assert(!error.message.includes(otherId));
        }
        for (const expected of [null, '', 'not-a-uuid']) {
          expectError(
            await request(
              '/outings',
              'POST',
              payload,
              owner,
              undefined,
              undefined,
              expected,
            ),
            400,
            'INVALID_INPUT',
          );
        }
        for (const [cookie, origin, status, code] of [
          ['', 'http://localhost:5181', 401, 'UNAUTHENTICATED'],
          [admin, 'http://localhost:5181', 403, 'FORBIDDEN'],
          [owner, 'https://attacker.example', 403, 'INVALID_ORIGIN'],
        ] as const) {
          expectError(
            await request(
              '/outings',
              'POST',
              payload,
              cookie,
              origin,
              undefined,
              null,
            ),
            status,
            code,
          );
        }
        assert.deepEqual(await counts(), beforeRejected);
        assert.deepEqual(await detail(created.outing.id), created.outing);
      },
    );

    await t.test(
      'Create retry is normalized, scoped to owner, race safe and never overwrites later edits',
      async () => {
        const key = randomUUID();
        const initial = write([0, 1]);
        initial.title = '  Kèo retry  ';
        initial.items[0]!.note = '  PRIVATE RETRY NOTE  ';
        const original = await create(initial, key);
        const normalized = {
          ...initial,
          title: initial.title.trim(),
          items: initial.items.map((item) => ({
            ...item,
            note: item.note?.trim() ?? null,
          })),
        };
        const replay = await request(
          '/outings',
          'POST',
          { clientRequestId: key.toUpperCase(), outing: normalized },
          owner,
        );
        assert.equal(replay.status, 200);
        assert.equal(
          outingCreateResponseSchema.parse(replay.body).data.replayed,
          true,
        );
        assert.equal(
          outingCreateResponseSchema.parse(replay.body).data.outing.id,
          original.outing.id,
        );
        const edited = await update(original.outing, {
          ...normalized,
          title: 'Owner changed after save',
          items: normalized.items.slice(0, 1),
        });
        const later = await request(
          '/outings',
          'POST',
          { clientRequestId: key, outing: initial },
          owner,
        );
        assert.equal(later.status, 200);
        assert.deepEqual(
          outingCreateResponseSchema.parse(later.body).data.outing,
          edited,
        );
        expectError(
          await request(
            '/outings',
            'POST',
            {
              clientRequestId: key,
              outing: { ...initial, title: 'Different request' },
            },
            owner,
          ),
          409,
          'IDEMPOTENCY_CONFLICT',
        );
        const anotherOwner = await create(normalized, key, other);
        assert.notEqual(anotherOwner.outing.id, original.outing.id);
        const raceKey = randomUUID();
        const results = await Promise.all(
          Array.from({ length: 4 }, () =>
            request(
              '/outings',
              'POST',
              { clientRequestId: raceKey, outing: normalized },
              owner,
            ),
          ),
        );
        assert.deepEqual(
          results.map((result) => result.status).sort(),
          [200, 200, 200, 201],
        );
        const ids = results.map(
          (result) =>
            outingCreateResponseSchema.parse(result.body).data.outing.id,
        );
        assert.equal(new Set(ids).size, 1);
        assert.equal(
          (
            await pool.query(
              'SELECT count(*)::int n FROM outing WHERE owner_id=$1 AND creation_key=$2',
              [ownerId, raceKey],
            )
          ).rows[0].n,
          1,
        );
        const audit = (
          await pool.query(
            'SELECT actor_id,request_id,action FROM outing_audit WHERE outing_id=$1 ORDER BY id',
            [original.outing.id],
          )
        ).rows;
        assert.equal(audit[0].actor_id, ownerId);
        assert.equal(audit[0].request_id, original.requestId);
        assert.notEqual(
          audit[0].request_id,
          '11111111-1111-4111-8111-111111111111',
        );
        assert.deepEqual(
          audit.map((row) => row.action),
          ['created', 'updated'],
        );
      },
    );

    await t.test(
      'Concurrent and stale edits preserve a single complete version and its choices',
      async () => {
        const original = (await create(write([0, 1, 2]))).outing;
        const a = { ...write([2, 0]), title: 'Concurrent A' };
        const b = { ...write([1]), title: 'Concurrent B' };
        const results = await Promise.all(
          [a, b].map((outing) =>
            request(
              `/outings/${original.id}`,
              'PUT',
              { version: original.version, outing },
              owner,
            ),
          ),
        );
        assert.deepEqual(
          results.map((result) => result.status).sort(),
          [200, 409],
        );
        expectError(
          results.find((result) => result.status === 409)!,
          409,
          'CONFLICT',
        );
        const winner = outingResponseSchema.parse(
          results.find((result) => result.status === 200)!.body,
        ).data;
        assert.equal(winner.version, original.version + 1);
        assert.deepEqual(await detail(original.id), winner);
        const intended = winner.title === a.title ? a : b;
        assert.deepEqual(
          winner.items.map((item) => item.catalogItemId),
          intended.items.map((item) => item.catalogItemId),
        );
        expectError(
          await request(
            `/outings/${original.id}`,
            'PUT',
            { version: original.version, outing: write() },
            owner,
          ),
          409,
          'CONFLICT',
        );
        expectError(
          await request(
            `/outings/${original.id}`,
            'DELETE',
            { version: original.version },
            owner,
          ),
          409,
          'CONFLICT',
        );
        expectError(
          await request(
            `/outings/${original.id}/share-links`,
            'POST',
            {
              version: original.version,
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            },
            owner,
          ),
          409,
          'CONFLICT',
        );
        assert.deepEqual(await detail(original.id), winner);
      },
    );

    await t.test(
      'Public sharing is an immutable allowlisted snapshot with one-time raw token disclosure',
      async () => {
        const original = (await create(write([1, 0]))).outing;
        const link = await share(original);
        const result = await request('/shared/outings/' + link.token);
        assert.equal(result.status, 200);
        assert.equal(result.cacheControl, 'no-store');
        const snapshot = publicOutingResponseSchema.parse(result.body).data;
        assert.equal(snapshot.title, original.title);
        assert.equal(snapshot.proposedTime, original.proposedTime);
        assert.deepEqual(
          snapshot.items.map((item) => item.catalog!.id),
          [catalog[1]!.id, catalog[0]!.id],
        );
        const publicText = JSON.stringify(result.body);
        for (const privateValue of [
          ownerId,
          otherId,
          adminId,
          'outing-owner@example.test',
          'PRIVATE OWNER NAME',
          'PRIVATE NOTE',
          'PRIVATE CATALOG REVIEW NOTE',
          'password',
          'token_hash',
          'catalogItemId',
          'reviewNote',
          'ownerId',
        ])
          assert(
            !publicText.includes(privateValue),
            `Public share leaked ${privateValue}`,
          );
        const list = await request(
          `/outings/${original.id}/share-links`,
          'GET',
          undefined,
          owner,
        );
        const listed = outingShareListResponseSchema.parse(list.body).data;
        assert.equal(listed.total, 1);
        assert.equal(listed.items[0]!.status, 'active');
        assert(!JSON.stringify(list.body).includes(link.token));
        assert(!JSON.stringify(list.body).includes('token_hash'));
        const stored = (
          await pool.query(
            'SELECT token_hash,to_jsonb(s)::text AS encoded FROM share_link s WHERE id=$1',
            [link.share.id],
          )
        ).rows[0];
        assert.equal(
          stored.token_hash,
          createHash('sha256').update(link.token).digest('hex'),
        );
        assert(!stored.encoded.includes(link.token));
        assert(!stored.encoded.includes('PRIVATE NOTE'));
        await update(original, {
          ...write([0]),
          title: 'PRIVATE EDIT AFTER SHARING',
          proposedTime: null,
        });
        const afterEdit = publicOutingResponseSchema.parse(
          (await request('/shared/outings/' + link.token)).body,
        ).data;
        assert.deepEqual(afterEdit, snapshot);
        expectError(await request('/shared/outings/' + 'x'.repeat(43)), 404);
        expectError(await request('/shared/outings/not-a-token'), 404);
      },
    );

    await t.test(
      'Expiry, owner revocation and share-list pagination apply without authentication for readers',
      async () => {
        const outing = (await create()).outing;
        const first = await share(outing);
        const second = await share(outing);
        const third = await share(outing);
        const page1 = outingShareListResponseSchema.parse(
          (
            await request(
              `/outings/${outing.id}/share-links?pageSize=2`,
              'GET',
              undefined,
              owner,
            )
          ).body,
        ).data;
        const page2 = outingShareListResponseSchema.parse(
          (
            await request(
              `/outings/${outing.id}/share-links?pageSize=2&page=2`,
              'GET',
              undefined,
              owner,
            )
          ).body,
        ).data;
        assert.equal(page1.total, 3);
        assert.equal(page1.hasNextPage, true);
        assert.equal(page2.hasNextPage, false);
        assert.equal(
          new Set([...page1.items, ...page2.items].map((item) => item.id)).size,
          3,
        );
        for (let i = 0; i < 2; i++) {
          const revoked = await request(
            `/outings/${outing.id}/share-links/${first.share.id}`,
            'DELETE',
            {},
            owner,
          );
          assert.equal(revoked.status, 200);
          outingShareRevokeResponseSchema.parse(revoked.body);
        }
        expectError(await request('/shared/outings/' + first.token), 404);
        await pool.query(
          "UPDATE share_link SET created_at=now()-interval '2 days',expires_at=now()-interval '1 second' WHERE id=$1",
          [second.share.id],
        );
        expectError(await request('/shared/outings/' + second.token), 404);
        assert.equal(
          (await request('/shared/outings/' + third.token)).status,
          200,
        );
        const statuses = outingShareListResponseSchema.parse(
          (
            await request(
              `/outings/${outing.id}/share-links`,
              'GET',
              undefined,
              owner,
            )
          ).body,
        ).data.items;
        assert.equal(
          statuses.find((item) => item.id === first.share.id)!.status,
          'revoked',
        );
        assert.equal(
          statuses.find((item) => item.id === second.share.id)!.status,
          'expired',
        );
      },
    );

    await t.test(
      'Live invitations require opt-in, reuse one grant and only expose the latest committed public projection',
      async () => {
        const outing = (await create(write([1, 0]))).outing;
        const snapshot = await share(outing);
        const path = `/outings/${outing.id}/invitation`;
        const status = async () =>
          outingInvitationStatusResponseSchema.parse(
            (await request(path, 'GET', undefined, owner)).body,
          ).data.activeShare;
        assert.equal(await status(), null);
        const ensure = (version: number) =>
          request(path, 'PUT', { version }, owner);
        const issued = await Promise.all(
          Array.from({ length: 6 }, () => ensure(outing.version)),
        );
        const links = issued.map((result) => {
          assert.equal(result.status, 200);
          assert.equal(result.cacheControl, 'no-store');
          return outingShareCreateResponseSchema.parse(result.body).data;
        });
        const link = links[0]!;
        assert(
          links.every((otherLink) => otherLink.sharePath === link.sharePath),
        );
        assert.equal((await status())?.id, link.share.id);
        assert(
          Math.abs(
            Date.parse(link.share.expiresAt) - Date.now() - 7 * 86400000,
          ) < 10000,
        );
        const stored = (
          await pool.query(
            "SELECT token_hash,public_projection,to_jsonb(s)::text encoded FROM share_link s WHERE outing_id=$1 AND mode='live'",
            [outing.id],
          )
        ).rows;
        assert.equal(stored.length, 1);
        assert.equal(
          stored[0].token_hash,
          createHash('sha256').update(link.token).digest('hex'),
        );
        assert.equal(stored[0].public_projection, null);
        assert(!stored[0].encoded.includes(link.token));
        const reader = () => openInvitation(link.token);
        assert.equal(link.sharePath, '/chia-se/loi-moi#' + link.token);
        const publicView = async () =>
          publicOutingInvitationResponseSchema.parse((await reader()).body)
            .data;
        const first = await publicView();
        assert.equal(first.mode, 'live');
        assert.equal(first.updatedAt, outing.updatedAt);
        const next = {
          ...write([0, 2]),
          title: 'Kế hoạch đã lưu',
          proposedTime: null,
        };
        expectError(
          await request(
            `/outings/${outing.id}`,
            'PUT',
            { version: outing.version + 1, outing: next },
            owner,
          ),
          409,
        );
        assert.deepEqual(await publicView(), first);
        const edited = await update(outing, next);
        const live = await publicView();
        assert.equal(live.title, edited.title);
        assert.equal(live.updatedAt, edited.updatedAt);
        assert.equal(live.proposedTime, null);
        assert.deepEqual(
          live.items.map((i) => i.catalog?.id),
          next.items.map((i) => i.catalogItemId),
        );
        for (const value of [
          ownerId,
          'PRIVATE',
          'outing-owner@example.test',
          'catalogItemId',
          'token_hash',
          'creationHash',
        ])
          assert(!JSON.stringify(live).includes(value));
        const legacy = publicOutingInvitationResponseSchema.parse(
          (await openInvitation(snapshot.token)).body,
        ).data;
        assert.equal(legacy.title, outing.title);
        assert.equal(legacy.mode, 'snapshot');
        assert.equal(legacy.updatedAt, snapshot.share.createdAt);
        expectError(await ensure(outing.version), 409, 'CONFLICT');
        assert.equal(
          outingShareCreateResponseSchema.parse(
            (await ensure(edited.version)).body,
          ).data.token,
          link.token,
        );
        const expiresAt = new Date(Date.now() + 600000).toISOString();
        const patch = (id: string, date = expiresAt) =>
          request(path + '/' + id, 'PATCH', { expiresAt: date }, owner);
        assert.equal(
          outingInvitationExpiryResponseSchema.parse(
            (await patch(link.share.id)).body,
          ).data.expiresAt,
          expiresAt,
        );
        assert.equal((await publicView()).expiresAt, expiresAt);
        expectError(await patch(snapshot.share.id), 404);
        expectError(await patch(link.share.id, '2020-01-01T00:00:00Z'), 400);
        const revoke = (id: string) =>
          request(
            `/outings/${outing.id}/share-links/${id}`,
            'DELETE',
            {},
            owner,
          );
        assert.equal((await revoke(link.share.id)).status, 200);
        assert.equal(await status(), null);
        const dead = await reader();
        expectError(dead, 404);
        assert.equal(dead.cacheControl, 'no-store');
        const replacement = outingShareCreateResponseSchema.parse(
          (await ensure(edited.version)).body,
        ).data;
        assert.notEqual(replacement.token, link.token);
        expectError(await patch(link.share.id), 404);
        assert.equal((await revoke(link.share.id)).status, 200);
        expectError(await reader(), 404);
        assert.equal(
          (await request('/shared/outings/' + replacement.token)).status,
          200,
        );
        await pool.query(
          "UPDATE share_link SET created_at=now()-interval '2 days',expires_at=now()-interval '1 minute' WHERE id=$1",
          [replacement.share.id],
        );
        expectError(await patch(replacement.share.id), 404);
        assert.equal(await status(), null);
        const newest = outingShareCreateResponseSchema.parse(
          (await ensure(edited.version)).body,
        ).data;
        assert.notEqual(newest.token, replacement.token);
        expectError(await request('/shared/outings/' + replacement.token), 404);
        const draft = await update(edited, write([], 'draft'));
        expectError(await request('/shared/outings/' + newest.token), 404);
        expectError(await ensure(draft.version), 409, 'OUTING_INCOMPLETE');
        const ready = await update(draft, write());
        assert.equal(await status(), null);
        expectError(await request('/shared/outings/' + newest.token), 404);
        const last = outingShareCreateResponseSchema.parse(
          (
            await request(
              path,
              'PUT',
              { version: ready.version, expiresAt },
              owner,
            )
          ).body,
        ).data;
        assert.equal(last.share.expiresAt, expiresAt);
        assert.equal(
          (
            await request(
              `/outings/${outing.id}`,
              'DELETE',
              { version: ready.version },
              owner,
            )
          ).status,
          200,
        );
        for (const token of [last.token, snapshot.token])
          expectError(await openInvitation(token), 404);
        assert(
          !logEntries.some(
            (entry) =>
              entry.includes(link.token) || entry.includes('/chia-se/keo/'),
          ),
        );
      },
    );

    await t.test(
      'Withdrawn or revised Discovery content cannot leak through new or existing shares',
      async () => {
        let outing = (await create(write([3]))).outing;
        const link = await share(outing);
        const invite = outingShareCreateResponseSchema.parse(
          (
            await request(
              `/outings/${outing.id}/invitation`,
              'PUT',
              { version: outing.version },
              owner,
            )
          ).body,
        ).data;
        let withdrawn = await catalogAction(catalog[3]!, 'unpublish');
        const unavailable = await detail(outing.id);
        assert.equal(unavailable.items[0]!.availability, 'unavailable');
        assert.equal(unavailable.items[0]!.catalog, null);
        const publicView = publicOutingResponseSchema.parse(
          (await request('/shared/outings/' + link.token)).body,
        ).data;
        assert.equal(publicView.items[0]!.availability, 'unavailable');
        assert.equal(publicView.items[0]!.catalog, null);
        const live = publicOutingInvitationResponseSchema.parse(
          (await openInvitation(invite.token)).body,
        ).data;
        assert.deepEqual(live.items, [
          { position: 1, availability: 'unavailable', catalog: null },
        ]);
        await request(
          `/outings/${outing.id}/share-links/${invite.share.id}`,
          'DELETE',
          {},
          owner,
        );
        expectError(
          await request(
            `/outings/${outing.id}/invitation`,
            'PUT',
            { version: outing.version },
            owner,
          ),
          409,
          'CATALOG_UNAVAILABLE',
        );
        expectError(
          await request(
            '/outings',
            'POST',
            { clientRequestId: randomUUID(), outing: write([3]) },
            owner,
          ),
          409,
          'CATALOG_UNAVAILABLE',
        );
        expectError(
          await request(
            '/outings',
            'POST',
            {
              clientRequestId: randomUUID(),
              outing: {
                ...write(),
                items: [{ catalogItemId: randomUUID(), note: null }],
              },
            },
            owner,
          ),
          409,
          'CATALOG_UNAVAILABLE',
        );
        const another = (await create(write([0]))).outing;
        expectError(
          await request(
            `/outings/${another.id}`,
            'PUT',
            { version: another.version, outing: write([0, 3]) },
            owner,
          ),
          409,
          'CATALOG_UNAVAILABLE',
        );
        assert.deepEqual(await detail(another.id), another);
        outing = await update(outing, {
          ...fromOuting(outing),
          title: 'Keep existing unavailable choice',
        });
        assert.equal(outing.items[0]!.catalog, null);
        expectError(
          await request(
            `/outings/${outing.id}/share-links`,
            'POST',
            {
              version: outing.version,
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            },
            owner,
          ),
          409,
          'CATALOG_UNAVAILABLE',
        );
        withdrawn = await catalogAction(withdrawn, 'publish');
        catalog[3] = withdrawn;
        const republished = publicOutingResponseSchema.parse(
          (await request('/shared/outings/' + link.token)).body,
        ).data;
        assert.equal(republished.items[0]!.availability, 'unavailable');
        assert.equal(republished.items[0]!.catalog, null);
        assert.equal(
          (await detail(outing.id)).items[0]!.availability,
          'available',
        );
        const replacementShare = await share(outing);
        assert.equal(
          publicOutingResponseSchema.parse(
            (await request('/shared/outings/' + replacementShare.token)).body,
          ).data.items[0]!.availability,
          'available',
        );
      },
    );

    await t.test(
      'Audit failure rolls back creation, replacement, sharing, revocation and deletion atomically',
      async () => {
        const outing = (await create(write([0, 1]))).outing;
        const link = await share(outing);
        const before = await detail(outing.id);
        const second = (await create()).outing;
        const invitePath = `/outings/${second.id}/invitation`;
        const live = outingShareCreateResponseSchema.parse(
          (await request(invitePath, 'PUT', { version: second.version }, owner))
            .body,
        ).data;
        const countsBefore = (
          await pool.query(
            'SELECT (SELECT count(*)::int FROM outing) AS outings,(SELECT count(*)::int FROM outing_item) AS items,(SELECT count(*)::int FROM share_link) AS shares',
          )
        ).rows[0];
        await pool.query(
          "CREATE FUNCTION test_outing_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'TEST FIXTURE audit failure'; END $$",
        );
        await pool.query(
          'CREATE TRIGGER test_outing_audit_failure BEFORE INSERT ON outing_audit FOR EACH ROW EXECUTE FUNCTION test_outing_audit_failure()',
        );
        try {
          expectError(
            await request(
              `/outings/${outing.id}/invitation`,
              'PUT',
              { version: outing.version },
              owner,
            ),
            500,
          );
          expectError(
            await request(
              invitePath + '/' + live.share.id,
              'PATCH',
              { expiresAt: new Date(Date.now() + 300000).toISOString() },
              owner,
            ),
            500,
          );
          expectError(
            await request(
              `/outings/${second.id}`,
              'PUT',
              { version: second.version, outing: write([], 'draft') },
              owner,
            ),
            500,
          );
          const stillActive = publicOutingInvitationResponseSchema.parse(
            (await openInvitation(live.token)).body,
          ).data;
          assert.equal(stillActive.expiresAt, live.share.expiresAt);
          assert.equal(stillActive.title, second.title);
          expectError(
            await request(
              '/outings',
              'POST',
              { clientRequestId: randomUUID(), outing: write([0, 1, 2]) },
              owner,
            ),
            500,
          );
          expectError(
            await request(
              `/outings/${outing.id}`,
              'PUT',
              {
                version: outing.version,
                outing: { ...write([2]), title: 'Should roll back' },
              },
              owner,
            ),
            500,
          );
          expectError(
            await request(
              `/outings/${outing.id}/share-links`,
              'POST',
              {
                version: outing.version,
                expiresAt: new Date(Date.now() + 60_000).toISOString(),
              },
              owner,
            ),
            500,
          );
          expectError(
            await request(
              `/outings/${outing.id}/share-links/${link.share.id}`,
              'DELETE',
              {},
              owner,
            ),
            500,
          );
          expectError(
            await request(
              `/outings/${outing.id}`,
              'DELETE',
              { version: outing.version },
              owner,
            ),
            500,
          );
          assert.deepEqual(await detail(outing.id), before);
          assert.equal(
            (await request('/shared/outings/' + link.token)).status,
            200,
          );
          assert.deepEqual(
            (
              await pool.query(
                'SELECT (SELECT count(*)::int FROM outing) AS outings,(SELECT count(*)::int FROM outing_item) AS items,(SELECT count(*)::int FROM share_link) AS shares',
              )
            ).rows[0],
            countsBefore,
          );
        } finally {
          await pool.query(
            'DROP TRIGGER test_outing_audit_failure ON outing_audit',
          );
          await pool.query('DROP FUNCTION test_outing_audit_failure()');
        }
      },
    );

    await t.test(
      'Deleting an outing hides private content, revokes shares and prevents creation-key resurrection',
      async () => {
        const initial = write([0]);
        const created = await create(initial);
        const link = await share(created.outing);
        for (let i = 0; i < 2; i++) {
          const result = await request(
            `/outings/${created.outing.id}`,
            'DELETE',
            { version: created.outing.version },
            owner,
          );
          assert.equal(result.status, 200);
          outingDeleteResponseSchema.parse(result.body);
        }
        expectError(
          await request(
            `/outings/${created.outing.id}`,
            'GET',
            undefined,
            owner,
          ),
          404,
        );
        expectError(
          await request(
            `/outings/${created.outing.id}`,
            'PUT',
            { version: created.outing.version, outing: initial },
            owner,
          ),
          404,
        );
        expectError(
          await request(
            `/outings/${created.outing.id}`,
            'DELETE',
            { version: created.outing.version },
            other,
          ),
          404,
        );
        expectError(
          await request(
            `/outings/${created.outing.id}/share-links`,
            'GET',
            undefined,
            owner,
          ),
          404,
        );
        expectError(await request('/shared/outings/' + link.token), 404);
        expectError(
          await request(
            '/outings',
            'POST',
            { clientRequestId: created.clientRequestId, outing: initial },
            owner,
          ),
          410,
          'OUTING_REMOVED',
        );
        const persisted = (
          await pool.query('SELECT deleted_at FROM outing WHERE id=$1', [
            created.outing.id,
          ])
        ).rows[0];
        assert(persisted.deleted_at);
        assert(
          (
            await pool.query('SELECT revoked_at FROM share_link WHERE id=$1', [
              link.share.id,
            ])
          ).rows[0].revoked_at,
        );
        const listing = outingListResponseSchema.parse(
          (await request('/outings?pageSize=50', 'GET', undefined, owner)).body,
        ).data;
        assert(!listing.items.some((item) => item.id === created.outing.id));
      },
    );

    await t.test(
      'Physical constraints protect cardinality, position uniqueness and ready-state persistence',
      async () => {
        const one = (await create(write([0]))).outing;
        await assert.rejects(
          pool.query('DELETE FROM outing_item WHERE outing_id=$1', [one.id]),
        );
        await assert.rejects(
          pool.query('UPDATE outing_item SET position=2 WHERE outing_id=$1', [
            one.id,
          ]),
        );
        await assert.rejects(
          pool.query('UPDATE outing_item SET note=$2 WHERE outing_id=$1', [
            one.id,
            'x'.repeat(501),
          ]),
        );
        const five = (await create(write([0, 1, 2, 4, 5]))).outing;
        await assert.rejects(
          pool.query(
            'INSERT INTO outing_item(outing_id,catalog_item_id,position,note) VALUES($1,$2,6,NULL)',
            [five.id, catalog[3]!.id],
          ),
        );
        await assert.rejects(
          pool.query('UPDATE outing_item SET position=1 WHERE outing_id=$1', [
            five.id,
          ]),
        );
        assert.deepEqual(await detail(one.id), one);
        assert.deepEqual(await detail(five.id), five);
      },
    );

    await t.test(
      'Revoked, expired and newly downgraded sessions lose Outings access immediately',
      async () => {
        const revoked = await login('outing-owner@example.test');
        assert.equal(
          (await request('/auth/logout', 'POST', {}, revoked)).status,
          200,
        );
        expectError(await request('/outings', 'GET', undefined, revoked), 401);
        const expired = await login('outing-owner@example.test');
        const digest = createHash('sha256')
          .update(expired.split('=')[1]!)
          .digest('hex');
        await pool.query(
          "UPDATE user_session SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
          [digest],
        );
        expectError(await request('/outings', 'GET', undefined, expired), 401);
        const changedRole = await login('outing-owner@example.test');
        await pool.query(
          "UPDATE user_account SET role='local_admin' WHERE id=$1",
          [ownerId],
        );
        expectError(
          await request('/outings', 'GET', undefined, changedRole),
          403,
        );
        expectError(
          await request(
            '/outings',
            'POST',
            { clientRequestId: randomUUID(), outing: write() },
            changedRole,
          ),
          403,
        );
      },
    );
  },
);
