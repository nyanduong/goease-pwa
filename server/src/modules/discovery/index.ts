import type { Pool } from 'pg';
import { identityAccess } from '../identity/index.js';
import { discoveryController } from './controllers/discovery.controller.js';
import { DiscoveryRepository } from './repositories/discovery.repository.js';
import { discoveryRoutes } from './routes/discovery.routes.js';
import { discoveryService } from './services/discovery.service.js';

export function discoveryRouters(pool: Pool, localSkipVerification = false) {
  return discoveryRoutes(
    discoveryController(discoveryService(new DiscoveryRepository(pool))),
    identityAccess(pool, localSkipVerification),
  );
}

// Public catalog facade for the concrete Outings consumer. No private models
// or SQL access escape the Discovery module.
export function discoveryCatalog(pool: Pool) {
  const { publicItems } = discoveryService(new DiscoveryRepository(pool));
  return { publicItems };
}
