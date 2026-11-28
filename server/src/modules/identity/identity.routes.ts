import { Router } from 'express';
import type { Pool } from 'pg';
import { identityController } from './identity.controller.js';
import { IdentityRepository } from './identity.repository.js';
export function identityRouter(pool: Pool, localSkipVerification = false) {
  const handlers = identityController(
    new IdentityRepository(pool),
    localSkipVerification,
  );
  const router = Router();
  router.use(handlers.protectWrites);
  router.post('/register', handlers.register);
  router.post('/verify', handlers.verify);
  router.post('/login', handlers.login);
  router.get('/me', handlers.authenticate, handlers.me);
  router.get(
    '/admin',
    handlers.authenticate,
    handlers.authorizeAdmin,
    handlers.admin,
  );
  router.post('/logout', handlers.logout);
  router.use(handlers.errors);
  return router;
}
