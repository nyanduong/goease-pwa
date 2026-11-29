import { Router } from 'express';
import type { identityController } from '../controllers/identity.controller.js';

export function identityRoutes(
  handlers: ReturnType<typeof identityController>,
) {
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
  router.get('/providers', handlers.providers);
  router.get('/google/start', handlers.googleStart);
  router.get('/google/callback', handlers.googleCallback);
  router.post('/recovery', handlers.recover);
  router.post('/recovery/reset', handlers.reset);
  router.get('/profile', handlers.authenticate, handlers.profile);
  router.post('/profile', handlers.authenticate, handlers.updateProfile);
  router.post('/password', handlers.authenticate, handlers.changePassword);
  router.use(handlers.errors);
  return router;
}
