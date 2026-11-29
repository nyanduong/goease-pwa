import type { Pool } from 'pg';
import { discoveryCatalog } from '../discovery/index.js';
import { identityAccess } from '../identity/index.js';
import { outingsController } from './controllers/outings.controller.js';
import { OutingsRepository } from './repositories/outings.repository.js';
import { outingsRoutes } from './routes/outings.routes.js';
import { outingsService } from './services/outings.service.js';

export function outingsRouters(pool: Pool, localSkipVerification = false) {
  const service = outingsService(
    new OutingsRepository(pool),
    discoveryCatalog(pool),
  );
  return outingsRoutes(
    outingsController(service),
    identityAccess(pool, localSkipVerification),
  );
}
