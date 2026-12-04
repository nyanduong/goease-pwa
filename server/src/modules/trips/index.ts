import type { Pool } from 'pg';
import { discoveryCatalog } from '../discovery/index.js';
import { identityAccess } from '../identity/index.js';
import { tripsController } from './controllers/trips.controller.js';
import { TripsRepository } from './repositories/trips.repository.js';
import { tripsRoutes } from './routes/trips.routes.js';
import { tripsService } from './services/trips.service.js';
import { tripInvitationService } from './services/trip-invitation.service.js';

export function tripsRouters(
  pool: Pool,
  localSkipVerification: boolean,
  invitationKey?: Buffer,
) {
  const repository = new TripsRepository(pool);
  const catalog = discoveryCatalog(pool);
  return tripsRoutes(
    tripsController(
      tripsService(repository, catalog),
      tripInvitationService(repository, catalog, invitationKey),
    ),
    identityAccess(pool, localSkipVerification),
  );
}
