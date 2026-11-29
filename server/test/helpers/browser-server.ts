import { createApp } from '../../src/app.js';
import { migrate } from '../../src/infrastructure/migrate.js';
import { testDatabase } from './test-database.js';

const database = await testDatabase();
await migrate(database.pool);
const server = createApp(
  undefined,
  async () => {
    await database.pool.query('SELECT 1');
  },
  database.pool,
).listen(3012, 'localhost');
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    server.close(() => {
      void database.close().then(() => process.exit(0));
    });
  });
