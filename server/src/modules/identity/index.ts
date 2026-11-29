export { identityRouter } from './identity.routes.js';
import type { Pool } from 'pg';
import { IdentityRepository } from './identity.repository.js';
import { identityController } from './identity.controller.js';

// Public boundary used by modules that require the existing session and role.
export function identityAccess(pool: Pool, localSkipVerification = false) {
  const { authenticate, authorizeAdmin, errors } = identityController(
    new IdentityRepository(pool),
    localSkipVerification,
  );
  return { authenticate, authorizeAdmin, errors };
}
