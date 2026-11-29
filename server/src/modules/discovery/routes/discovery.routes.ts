import { Router } from 'express';
import type { identityAccess } from '../../identity/index.js';
import type { discoveryController } from '../controllers/discovery.controller.js';

export function discoveryRoutes(
  handlers: ReturnType<typeof discoveryController>,
  access: ReturnType<typeof identityAccess>,
) {
  const publicRouter = Router();
  publicRouter.get('/metadata', handlers.metadata);
  publicRouter.get('/feed', handlers.feed);
  publicRouter.get('/items', handlers.list(false));
  publicRouter.get('/map', handlers.list(false, true));
  publicRouter.get('/items/:id', handlers.detail(false));
  publicRouter.use(handlers.errors);
  const adminRouter = Router();
  adminRouter.use(
    access.authenticate,
    access.authorizeAdmin,
    handlers.protectWrites,
  );
  adminRouter.get('/items', handlers.list(true));
  adminRouter.post('/items', handlers.create);
  adminRouter.get('/items/:id', handlers.detail(true));
  adminRouter.put('/items/:id', handlers.update);
  adminRouter.post('/items/:id/sources', handlers.source(true));
  adminRouter.put('/items/:id/sources/:sourceId', handlers.source(false));
  adminRouter.post('/items/:id/verify', handlers.action('verified'));
  adminRouter.post('/items/:id/publish', handlers.action('published'));
  adminRouter.post('/items/:id/unpublish', handlers.action('unpublished'));
  adminRouter.get('/items/:id/audit', handlers.audit);
  adminRouter.use(access.errors, handlers.errors);
  return { publicRouter, adminRouter };
}
