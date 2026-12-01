import type { Pool } from 'pg';
import { discoveryCatalog } from '../discovery/index.js';
import { identityAccess } from '../identity/index.js';
import { outingsController } from './controllers/outings.controller.js';
import { OutingsRepository } from './repositories/outings.repository.js';
import { outingsRoutes } from './routes/outings.routes.js';
import { outingsService } from './services/outings.service.js';
import { outingInvitationService } from './services/outing-invitation.service.js';
import { sharedOutingService } from './services/shared-outing.service.js';

export function outingsRouters(
  pool: Pool,
  localSkipVerification = false,
  invitationKey?: Buffer,
) {
  const repo = new OutingsRepository(pool);
  const catalog = discoveryCatalog(pool);
  return outingsRoutes(
    outingsController(
      outingsService(repo, catalog),
      outingInvitationService(repo, catalog, invitationKey),
      sharedOutingService(repo, catalog),
    ),
    identityAccess(pool, localSkipVerification),
  );
}
