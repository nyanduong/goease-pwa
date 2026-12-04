import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createApp } from '../../src/app.js';
import { createDatabasePool } from '../../src/infrastructure/database.js';
import { migrate } from '../../src/infrastructure/migrate.js';
import { seedDiscovery } from '../../src/modules/discovery/seeds/discovery.seed.js';
import { seedRewardFixture } from './rewards-fixture.js';
const url = new URL(process.env.GOEASE_TEST_DATABASE_URL ?? '');
if (
  process.env.NODE_ENV === 'production' ||
  !['postgres:', 'postgresql:'].includes(url.protocol) ||
  !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
  !url.pathname.endsWith('_test') ||
  url.search
)
  throw new Error(
    'Select an explicit local PostgreSQL _test database without URL options.',
  );
const admin = createDatabasePool(url.toString());
try {
  await admin.query('CREATE SCHEMA IF NOT EXISTS w3_preview_v1');
} finally {
  await admin.end();
}
url.searchParams.set('options', '-c search_path=w3_preview_v1');
const db = createDatabasePool(url.toString());
const webOrigin = 'http://127.0.0.1:5293';
process.env.GOEASE_WEB_ORIGIN = webOrigin;
process.env.GOEASE_API_PORT = '3093';
process.env.VITE_W3_TEST = 'true';
await migrate(db);
await seedRewardFixture(db);
await seedDiscovery(db);
const api = createApp(
  undefined,
  async () => {
    await db.query('SELECT 1');
  },
  db,
  false,
  undefined,
  true,
).listen(3093, 'localhost');
await once(api, 'listening');
const web = await createServer({
  root: fileURLToPath(new URL('../../../client/', import.meta.url)),
  server: { host: '127.0.0.1', port: 5293, strictPort: true },
});
try {
  await web.listen();
} catch (error) {
  api.close();
  await db.end();
  throw error;
}
console.log('GoEase W3 test preview: ' + webOrigin + '/uu-dai');
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, async () => {
    await web.close();
    api.closeAllConnections();
    await new Promise<void>((r) => api.close(() => r()));
    await db.end();
  });
