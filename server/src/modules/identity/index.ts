import type { Pool } from 'pg';
import { IdentityRepository } from './repositories/identity.repository.js';
import { identityController } from './controllers/identity.controller.js';
import { identityRoutes } from './routes/identity.routes.js';
import { identityService } from './services/identity.service.js';
import { customerService } from './services/customer.service.js';
import { googleService } from './services/google.service.js';

function composeIdentity(pool: Pool, localSkipVerification: boolean) {
  const repository = new IdentityRepository(pool);
  const customer = customerService(repository);
  return identityController(
    identityService(repository, localSkipVerification),
    customer,
    googleService(customer),
  );
}

export function identityRouter(pool: Pool, localSkipVerification = false) {
  return identityRoutes(composeIdentity(pool, localSkipVerification));
}

// Public boundary used by modules that require the existing session and role.
export function identityAccess(pool: Pool, localSkipVerification = false) {
  const { authenticate, authorizeAdmin, errors } = composeIdentity(
    pool,
    localSkipVerification,
  );
  return { authenticate, authorizeAdmin, errors };
}
