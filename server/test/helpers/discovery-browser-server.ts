import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { migrate } from '../../src/infrastructure/migrate.js';
import { DiscoveryRepository } from '../../src/modules/discovery/repositories/discovery.repository.js';
import { discoveryService } from '../../src/modules/discovery/services/discovery.service.js';
import { hashSecret } from '../../src/modules/identity/security/identity.crypto.js';
import { testDatabase } from './test-database.js';

// These credentials and synthetic listings exist only in a test-owned schema.
export const discoveryBrowserAccounts = {
  admin: 'discovery-browser-admin@example.test',
  traveler: 'discovery-browser-traveler@example.test',
  password: 'BrowserTest1234',
};

export async function startDiscoveryBrowserServer() {
  const database = await testDatabase();
  try {
    await migrate(database.pool);
    const adminId = randomUUID();
    const passwordHash = await hashSecret(discoveryBrowserAccounts.password);
    await database.pool.query(
      `INSERT INTO user_account(id,email,password_hash,role,verified_at)
       VALUES ($1,$2,$3,'local_admin',now()),($4,$5,$3,'traveler',now())`,
      [
        adminId,
        discoveryBrowserAccounts.admin,
        passwordHash,
        randomUUID(),
        discoveryBrowserAccounts.traveler,
      ],
    );
    const service = discoveryService(new DiscoveryRepository(database.pool));
    const actor = { id: adminId, requestId: randomUUID() };
    for (let i = 0; i < 55; i++) {
      let item = await service.create(
        {
          kind: 'place',
          slug: `browser-test-fixture-${i}`,
          title: `TEST FIXTURE BROWSER ${String(i).padStart(2, '0')}`,
          summary: 'Synthetic browser fixture in an isolated test database.',
          description:
            'Not a real travel listing. Never seed into the application database.',
          areaCode: 'can-tho',
          categoryCodes: [i % 2 ? 'van-hoa' : 'song-nuoc'],
          audienceCodes: ['ban-be'],
          address: null,
          location: {
            latitude: 10.01 + i * 0.001,
            longitude: 105.74 + i * 0.001,
          },
          price:
            i % 2
              ? {
                  status: 'unknown',
                  min: null,
                  max: null,
                  currency: 'VND',
                  note: null,
                }
              : {
                  status: 'free',
                  min: 0,
                  max: 0,
                  currency: 'VND',
                  note: 'Synthetic fixture',
                },
          schedule: { status: 'unknown', summary: null, windows: [] },
          website: null,
          phone: null,
          images: [],
          place: { accessInformation: null },
          experience: null,
          event: null,
        },
        actor,
      );
      item = await service.source(
        item.id,
        null,
        {
          version: item.version,
          label: 'Synthetic browser fixture source',
          url: `https://example.test/browser-fixture/${i}`,
          rights: 'permitted',
          rightsBasis: 'Synthetic test data created for isolated tests.',
          observedAt: '2026-01-01T00:00:00Z',
          scopes: ['content', 'location', 'price'],
          outcome: 'confirmed',
          reviewNote: 'Synthetic fixture only; no real world claim.',
        },
        actor,
      );
      item = await service.action(
        item.id,
        'verified',
        {
          version: item.version,
          reason: 'Synthetic test fixture verification.',
        },
        actor,
      );
      await service.action(
        item.id,
        'published',
        {
          version: item.version,
          reason: 'Publish only inside isolated test schema.',
        },
        actor,
      );
    }
    const server = createApp(
      () => {},
      async () => {
        await database.pool.query('SELECT 1');
      },
      database.pool,
    ).listen(3013, 'localhost');
    await once(server, 'listening');
    return async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections();
      });
      await database.close();
    };
  } catch (error) {
    await database.close();
    throw error;
  }
}
