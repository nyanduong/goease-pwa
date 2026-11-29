import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import {
  catalogItemResponseSchema,
  catalogListResponseSchema,
  discoveryFeedSchema,
  discoveryMetadataSchema,
  type CatalogWrite,
  type AdminCatalogItem,
  type CatalogListResponse,
  type DiscoveryFeed,
} from '@goease/contracts';
type TestData = AdminCatalogItem &
  CatalogListResponse['data'] &
  DiscoveryFeed & {
    entries: { action: string; actorId: string; requestId: string }[];
  };
import { createApp } from '../../../src/app.js';
import { migrate } from '../../../src/infrastructure/migrate.js';
import { testDatabase } from '../../helpers/test-database.js';
import { discoveryWindow } from '../../../src/modules/discovery/rules/discovery.rules.js';
import { seedDiscovery } from '../../../src/modules/discovery/seeds/discovery.seed.js';

export function fixtureItem(index = 0): CatalogWrite {
  return {
    kind: 'place',
    slug: `test-fixture-${index}`,
    title: `TEST FIXTURE ${String(index).padStart(2, '0')}`,
    summary: 'Synthetic test fixture; not a real travel listing.',
    description: 'Only stored in an isolated PostgreSQL test schema.',
    areaCode: 'can-tho',
    categoryCodes: ['song-nuoc'],
    audienceCodes: ['ban-be'],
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
}
test('Vietnam calendar windows handle Sunday, UTC rollover and custom ranges', () => {
  assert.deepEqual(
    discoveryWindow({ when: 'today' }, new Date('2026-11-29T18:00:00Z')),
    { from: '2026-11-29T17:00:00.000Z', to: '2026-11-30T17:00:00.000Z' },
  );
  assert.deepEqual(
    discoveryWindow({ when: 'weekend' }, new Date('2026-11-29T05:00:00Z')),
    { from: '2026-11-27T17:00:00.000Z', to: '2026-11-29T17:00:00.000Z' },
  );
  assert.equal(discoveryWindow({ when: 'any' }), null);
});

test(
  'Discovery integrates with PostgreSQL, PostGIS and real Identity sessions',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const db = await testDatabase();
    t.after(() => db.close());
    await migrate(db.pool);
    const server = createApp(
      () => {},
      async () => {
        await db.pool.query('SELECT 1');
      },
      db.pool,
      true,
    ).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(
      () => new Promise<void>((resolve) => server.close(() => resolve())),
    );
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
    async function request(
      path: string,
      method = 'GET',
      body?: unknown,
      cookie = '',
      origin = 'http://localhost:5181',
    ) {
      const response = await fetch(base + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          Cookie: cookie,
          'X-Request-Id': '11111111-1111-4111-8111-111111111111',
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      // Successful endpoint shapes are checked below using the shared schemas.
      const json = (await response.json()) as { ok: boolean; data: TestData };
      return {
        status: response.status,
        body: json,
        cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '',
        requestId: response.headers.get('x-request-id'),
      };
    }
    async function login(email: string, admin: boolean) {
      assert.equal(
        (
          await request('/auth/register', 'POST', {
            email,
            password: 'Test1234',
          })
        ).status,
        202,
      );
      if (admin)
        await db.pool.query(
          "UPDATE user_account SET role='local_admin',verified_at=now() WHERE email=$1",
          [email],
        );
      const result = await request('/auth/login', 'POST', {
        email,
        password: 'Test1234',
      });
      assert.equal(result.status, 200);
      return result.cookie;
    }
    const admin = await login('discovery-admin@example.test', true);
    const traveler = await login('discovery-traveler@example.test', false);
    async function create(data: CatalogWrite) {
      const result = await request('/admin/catalog/items', 'POST', data, admin);
      assert.equal(result.status, 201, JSON.stringify(result.body));
      return result.body.data as AdminCatalogItem;
    }
    async function evidence(
      item: AdminCatalogItem,
      extra: Record<string, unknown> = {},
    ) {
      return request(
        `/admin/catalog/items/${item.id}/sources`,
        'POST',
        {
          version: item.version,
          label: 'Synthetic evidence for automated test',
          url: `https://example.test/source/${item.slug}`,
          rights: 'permitted',
          rightsBasis: 'Synthetic fixtures belong only in automated tests.',
          observedAt: '2026-01-01T00:00:00Z',
          scopes: ['content', 'location', 'price', 'schedule', 'media'],
          outcome: 'confirmed',
          reviewNote: 'Test operator checked synthetic test data.',
          ...extra,
        },
        admin,
      );
    }
    let lastActionRequestId: string | null = null;
    async function action(
      item: AdminCatalogItem,
      name: string,
      expected = 200,
    ) {
      const result = await request(
        `/admin/catalog/items/${item.id}/${name}`,
        'POST',
        {
          version: item.version,
          reason: 'Automated fixture verification in isolated test database.',
        },
        admin,
      );
      assert.equal(result.status, expected, JSON.stringify(result.body));
      lastActionRequestId = result.requestId;
      return result.body.data as AdminCatalogItem;
    }
    async function publish(data: CatalogWrite) {
      const initial = await create(data),
        source = await evidence(initial);
      assert.equal(source.status, 201, JSON.stringify(source.body));
      return action(await action(source.body.data, 'verify'), 'publish');
    }
    let first: AdminCatalogItem;
    await t.test(
      'Guest and Traveler cannot mutate or inspect drafts; Origin and input are enforced',
      async () => {
        first = await create(fixtureItem(1));
        for (const [cookie, status] of [
          ['', 401],
          [traveler, 403],
        ] as const) {
          assert.equal(
            (await request('/admin/catalog/items', 'GET', undefined, cookie))
              .status,
            status,
          );
          assert.equal(
            (
              await request(
                '/admin/catalog/items',
                'POST',
                fixtureItem(2),
                cookie,
              )
            ).status,
            status,
          );
          for (const path of [
            `/items/${first.id}`,
            `/items/${first.id}/sources`,
            `/items/${first.id}/verify`,
            `/items/${first.id}/publish`,
            `/items/${first.id}/unpublish`,
          ]) {
            assert.equal(
              (await request('/admin/catalog' + path, 'POST', {}, cookie))
                .status,
              status,
            );
          }
        }
        assert.equal(
          (await request(`/discovery/items/${first.id}`)).status,
          404,
        );
        assert.equal(
          (
            await request(
              '/admin/catalog/items',
              'POST',
              fixtureItem(2),
              admin,
              'https://attacker.example',
            )
          ).status,
          403,
        );
        assert.equal(
          (
            await request(
              '/admin/catalog/items',
              'POST',
              {
                ...fixtureItem(2),
                verification: 'verified',
                ownerId: randomUUID(),
              },
              admin,
            )
          ).status,
          400,
        );
        assert.equal(
          (
            await request(
              '/admin/catalog/items',
              'POST',
              { ...fixtureItem(2), website: 'javascript:alert(1)' },
              admin,
            )
          ).status,
          400,
        );
        assert.equal(
          (
            await request(
              '/admin/catalog/items',
              'POST',
              {
                ...fixtureItem(2),
                price: {
                  status: 'unknown',
                  min: 0,
                  max: 0,
                  currency: 'VND',
                  note: null,
                },
              },
              admin,
            )
          ).status,
          400,
        );
        assert.equal(
          (
            await request(
              '/admin/catalog/items',
              'POST',
              {
                ...fixtureItem(2),
                experience: {
                  placeId: null,
                  conditions: null,
                  organizer: null,
                },
              },
              admin,
            )
          ).status,
          400,
        );
        await action(first, 'verify', 409);
        await action(first, 'publish', 409);
      },
    );
    await t.test(
      'Evidence gates verification/publication, no fake success, private notes do not leak',
      async () => {
        assert.equal(
          (await evidence(first, { rights: 'restricted' })).status,
          400,
        );
        assert.equal((await evidence(first, { reviewNote: null })).status, 400);
        assert.equal(
          (await evidence(first, { observedAt: '2099-01-01T00:00:00Z' }))
            .status,
          400,
        );
        const pending = await evidence(first, {
          outcome: 'pending',
          rights: 'unknown',
          rightsBasis: null,
          reviewNote: null,
        });
        assert.equal(pending.status, 201);
        first = pending.body.data;
        await action(first, 'verify', 409);
        const sourceId = first.sources[0]!.id;
        const reviewed = await request(
          `/admin/catalog/items/${first.id}/sources/${sourceId}`,
          'PUT',
          {
            version: first.version,
            label: 'Reviewed synthetic evidence',
            url: `https://example.test/source/${first.slug}`,
            rights: 'permitted',
            rightsBasis: 'Test fixture permission',
            observedAt: '2026-01-01T00:00:00Z',
            scopes: ['content'],
            outcome: 'confirmed',
            reviewNote: 'Private operator review note for fixture.',
          },
          admin,
        );
        assert.equal(reviewed.status, 200);
        first = await action(
          await action(reviewed.body.data, 'verify'),
          'publish',
        );
        const detail = await request(`/discovery/items/${first.id}`);
        assert.equal(detail.status, 200);
        catalogItemResponseSchema.parse(detail.body);
        assert.equal(detail.body.data.price.min, null);
        assert.equal('reviewNote' in detail.body.data.sources[0]!, false);
        assert.equal('contentRevision' in detail.body.data, false);
        const audit = await request(
          `/admin/catalog/items/${first.id}/audit`,
          'GET',
          undefined,
          admin,
        );
        assert.deepEqual(
          audit.body.data.entries.map((e: { action: string }) => e.action),
          ['published', 'verified', 'source_saved', 'source_saved', 'created'],
        );
        assert(
          audit.body.data.entries.every(
            (e: { actorId: string }) => !!e.actorId,
          ),
        );
        assert.equal(
          audit.body.data.entries[0]!.requestId,
          lastActionRequestId,
        );
        assert.notEqual(
          lastActionRequestId,
          '11111111-1111-4111-8111-111111111111',
        );
      },
    );
    await t.test(
      'Rejected provenance is retained while a valid replacement can be published',
      async () => {
        const rejected = await evidence(first, {
          url: 'https://example.test/rejected',
          rights: 'restricted',
          outcome: 'rejected',
          rightsBasis: null,
          reviewNote: 'Rejected source must not be used.',
        });
        assert.equal(rejected.status, 201);
        first = await action(
          await action(rejected.body.data, 'verify'),
          'publish',
        );
        const detail = await request('/discovery/items/' + first.id);
        assert.equal(detail.body.data.sources.length, 1);
        assert.equal(first.sources.length, 2);
      },
    );
    await t.test(
      'Real pagination, category/area/audience/price and injection-safe search',
      async () => {
        for (let i = 2; i <= 27; i++) {
          const item = fixtureItem(i);
          if (i % 2 === 0) {
            item.categoryCodes = ['van-hoa'];
            item.audienceCodes = ['gia-dinh'];
            item.price = {
              status: 'free',
              min: 0,
              max: 0,
              currency: 'VND',
              note: null,
            };
          }
          if (i === 3)
            item.price = {
              status: 'known',
              min: 100000,
              max: 150000,
              currency: 'VND',
              note: null,
            };
          await publish(item);
        }
        const page1 = await request('/discovery/items?pageSize=20&sort=title'),
          page2 = await request(
            '/discovery/items?pageSize=20&page=2&sort=title',
          );
        catalogListResponseSchema.parse(page1.body);
        catalogListResponseSchema.parse(page2.body);
        assert.equal(page1.body.data.total, 27);
        assert.equal(page1.body.data.items.length, 20);
        assert.equal(page2.body.data.items.length, 7);
        const ids = [...page1.body.data.items, ...page2.body.data.items].map(
          (i: { id: string }) => i.id,
        );
        assert.equal(new Set(ids).size, 27);
        assert.equal(page2.body.data.hasNextPage, false);
        assert.equal(
          (await request('/discovery/items?page=99')).body.data.total,
          27,
        );
        assert.equal(
          (
            await request(
              '/discovery/items?category=van-hoa&audience=gia-dinh&cost=free',
            )
          ).body.data.total,
          13,
        );
        assert.equal(
          (await request('/discovery/items?minPrice=1&maxPrice=200000')).body
            .data.total,
          1,
        );
        assert.equal(
          (await request('/discovery/items?area=missing')).body.data.total,
          0,
        );
        assert.equal(
          (
            await request(
              '/discovery/items?q=' + encodeURIComponent("' OR 1=1 --"),
            )
          ).body.data.total,
          0,
        );
        for (const query of [
          'page=0',
          'pageSize=51',
          'page=1&page=2',
          'sort=id;DROP TABLE user_account',
          'latitude=10',
          'bbox=180,90,-180,-90',
          'cost=unknown&maxPrice=100',
          'when=custom&from=2026-01-01T00:00:00Z&to=2027-01-01T00:00:00Z',
        ])
          assert.equal(
            (await request('/discovery/items?' + query)).status,
            400,
            query,
          );
      },
    );
    await t.test(
      'PostGIS radius/bbox/distance and verified schedules exclude unknowns',
      async () => {
        const item = fixtureItem(28);
        item.location = { latitude: 10.03, longitude: 105.78 };
        item.schedule = {
          status: 'weekly',
          summary: 'Synthetic 24-hour schedule',
          windows: Array.from({ length: 7 }, (_, i) => ({
            weekday: i + 1,
            opensMinute: 0,
            closesMinute: 1440,
          })),
        };
        const geo = await publish(item);
        const map = await request(
          '/discovery/map?bbox=105.77,10.02,105.79,10.04',
        );
        assert.equal(map.body.data.total, 1);
        assert.equal(map.body.data.items[0]!.id, geo.id);
        assert.match(
          map.body.data.items[0]!.directionsUrl!,
          /destination=10.03,105.78/,
        );
        assert.equal((await request('/discovery/map')).body.data.total, 1);
        const near = await request(
          '/discovery/items?latitude=10.03&longitude=105.78&radiusMeters=100&sort=distance',
        );
        assert.equal(near.body.data.total, 1);
        assert(near.body.data.items[0]!.distanceMeters! < 1);
        assert.equal(
          (
            await request(
              '/discovery/items?latitude=11&longitude=105&radiusMeters=100',
            )
          ).body.data.total,
          0,
        );
        assert.equal(
          (await request('/discovery/items?when=today')).body.data.total,
          1,
        );
        const feed = await request('/discovery/feed');
        discoveryFeedSchema.parse(feed.body);
        assert.equal(feed.body.data.today.length, 1);
        discoveryMetadataSchema.parse(
          (await request('/discovery/metadata')).body,
        );
      },
    );
    await t.test(
      'Event expiry/cancellation, experience/place links and custom half-open windows',
      async () => {
        const now = Date.now();
        for (const [i, start, end, status] of [
          [29, -7200000, -3600000, 'scheduled'],
          [30, 3600000, 7200000, 'scheduled'],
          [31, 3600000, 7200000, 'cancelled'],
        ] as const) {
          const event = fixtureItem(i);
          event.kind = 'event';
          event.place = null;
          event.event = {
            placeId: null,
            experienceId: null,
            startsAt: new Date(now + start).toISOString(),
            endsAt: new Date(now + end).toISOString(),
            timeZone: 'Asia/Ho_Chi_Minh',
            status,
            conditions: null,
            organizer: null,
          };
          const saved = await publish(event);
          const detail = await request('/discovery/items/' + saved.id);
          assert.equal(
            detail.body.data.eventState,
            status === 'cancelled'
              ? 'cancelled'
              : i === 29
                ? 'expired'
                : 'upcoming',
          );
        }
        assert.equal(
          (await request('/discovery/items?kind=event')).body.data.total,
          1,
        );
        assert.equal(
          (await request('/discovery/items?kind=event&eventState=past')).body
            .data.total,
          1,
        );
        assert.equal(
          (await request('/discovery/items?kind=event&eventState=all')).body
            .data.total,
          3,
        );
        assert.equal(
          (
            await request(
              '/admin/catalog/items?kind=event',
              'GET',
              undefined,
              admin,
            )
          ).body.data.total,
          3,
        );
        const oldDraft = fixtureItem(35);
        oldDraft.kind = 'event';
        oldDraft.place = null;
        oldDraft.event = {
          placeId: null,
          experienceId: null,
          startsAt: '2020-01-01T00:00:00+07:00',
          endsAt: '2020-01-02T00:00:00+07:00',
          timeZone: 'Asia/Ho_Chi_Minh',
          status: 'cancelled',
          conditions: null,
          organizer: null,
        };
        await create(oldDraft);
        assert.equal(
          (
            await request(
              '/admin/catalog/items?kind=event',
              'GET',
              undefined,
              admin,
            )
          ).body.data.total,
          4,
        );
        const from = new Date(now + 3600000).toISOString(),
          to = new Date(now + 7200000).toISOString();
        assert.equal(
          (
            await request(
              '/discovery/items?kind=event&when=custom&from=' +
                encodeURIComponent(from) +
                '&to=' +
                encodeURIComponent(to),
            )
          ).body.data.total,
          1,
        );
        const draftPlace = await create(fixtureItem(32));
        const exp = fixtureItem(33);
        exp.kind = 'experience';
        exp.place = null;
        exp.experience = {
          placeId: draftPlace.id,
          conditions: 'Synthetic conditions',
          organizer: null,
        };
        const saved = await publish(exp);
        assert.equal(
          (await request('/discovery/items/' + saved.id)).body.data.experience!
            .placeId,
          null,
        );
        const bad = fixtureItem(34);
        bad.kind = 'experience';
        bad.place = null;
        bad.experience = {
          placeId: randomUUID(),
          conditions: null,
          organizer: null,
        };
        assert.equal(
          (await request('/admin/catalog/items', 'POST', bad, admin)).status,
          400,
        );
      },
    );
    await t.test(
      'Concurrent writes conflict, edits invalidate evidence and publication, foreign media is rejected',
      async () => {
        const data = fixtureItem(1);
        data.title = 'Edited fixture';
        const results = await Promise.all([
          request(
            `/admin/catalog/items/${first.id}`,
            'PUT',
            { version: first.version, item: data },
            admin,
          ),
          request(
            `/admin/catalog/items/${first.id}`,
            'PUT',
            { version: first.version, item: data },
            admin,
          ),
        ]);
        assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
        first = results.find((r) => r.status === 200)!.body.data;
        assert.equal(first.publication, 'draft');
        assert.equal(first.verification, 'unverified');
        assert.equal(
          (await request(`/discovery/items/${first.id}`)).status,
          404,
        );
        await action(first, 'verify', 409);
        data.images = [
          {
            url: 'https://example.test/image.jpg',
            alt: 'Fixture',
            attribution: 'Fixture author',
            license: 'CC0',
            licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
            sourceId: randomUUID(),
          },
        ];
        assert.equal(
          (
            await request(
              `/admin/catalog/items/${first.id}`,
              'PUT',
              { version: first.version, item: data },
              admin,
            )
          ).status,
          400,
        );
        const unchanged = await request(
          `/admin/catalog/items/${first.id}`,
          'GET',
          undefined,
          admin,
        );
        assert.equal(unchanged.body.data.version, first.version);
        const other = await publish(fixtureItem(40));
        await action(other, 'unpublish');
        assert.equal(
          (await request('/discovery/items/' + other.id)).status,
          404,
        );
        assert.equal(
          (await db.pool.query('SELECT count(*)::int n FROM user_account'))
            .rows[0].n,
          2,
        );
      },
    );
    await t.test(
      'SQL constraints reject incomplete subtypes, bad prices and fabricated verification',
      async () => {
        await assert.rejects(
          db.pool.query(
            "UPDATE catalog_item SET price_status='free',price_min=NULL,price_max=NULL WHERE id=$1",
            [first.id],
          ),
        );
        await assert.rejects(
          db.pool.query(
            "UPDATE catalog_item SET verification_status='verified',verified_at=now(),publication_status='published' WHERE id=$1",
            [first.id],
          ),
        );
        await assert.rejects(
          db.pool.query('DELETE FROM place WHERE catalog_item_id=$1', [
            first.id,
          ]),
        );
        await assert.rejects(
          db.pool.query('INSERT INTO experience(catalog_item_id) VALUES($1)', [
            first.id,
          ]),
        );
      },
    );
    await t.test(
      'Revoked and expired Identity sessions cannot manage catalog',
      async () => {
        assert.equal(
          (await request('/auth/logout', 'POST', {}, admin)).status,
          200,
        );
        assert.equal(
          (await request('/admin/catalog/items', 'GET', undefined, admin))
            .status,
          401,
        );
        await db.pool.query(
          "UPDATE user_session SET expires_at=now()-interval '1 second'",
        );
        assert.equal(
          (await request('/admin/catalog/items', 'GET', undefined, traveler))
            .status,
          401,
        );
      },
    );
  },
);

test(
  'Source-backed seed is atomic, idempotent and preserves owner edits including slugs',
  { skip: !process.env.GOEASE_TEST_DATABASE_URL },
  async (t) => {
    const db = await testDatabase();
    t.after(() => db.close());
    await migrate(db.pool);
    assert.deepEqual(await seedDiscovery(db.pool), { created: 10, skipped: 0 });
    const before = (
      await db.pool.query('SELECT id,version FROM catalog_item ORDER BY id')
    ).rows;
    await db.pool.query(
      "UPDATE catalog_item SET slug='owner-renamed-place',title='Owner edited title' WHERE id=$1",
      [before[0]!.id],
    );
    const results = await Promise.all([
      seedDiscovery(db.pool),
      seedDiscovery(db.pool),
    ]);
    assert.deepEqual(results, [
      { created: 0, skipped: 10 },
      { created: 0, skipped: 10 },
    ]);
    assert.equal(
      (await db.pool.query('SELECT count(*)::int n FROM catalog_audit')).rows[0]
        .n,
      10,
    );
    assert.equal(
      (
        await db.pool.query('SELECT title FROM catalog_item WHERE id=$1', [
          before[0]!.id,
        ])
      ).rows[0].title,
      'Owner edited title',
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM catalog_item WHERE publication_status='published' AND price_status='unknown' AND schedule_status='unknown'",
        )
      ).rows[0].n,
      10,
    );
    assert.equal(
      (await db.pool.query('SELECT count(*)::int n FROM user_account')).rows[0]
        .n,
      0,
    );
  },
);
