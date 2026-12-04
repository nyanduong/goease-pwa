import { Router } from 'express';
import type { identityAccess } from '../../identity/index.js';
import type { tripsController } from '../controllers/trips.controller.js';

export function tripsRoutes(
  controller: ReturnType<typeof tripsController>,
  access: ReturnType<typeof identityAccess>,
) {
  const ownerRouter = Router();
  ownerRouter.use(access.authenticate, controller.authorize);
  ownerRouter.get('/', controller.list);
  ownerRouter.post('/', controller.create);
  ownerRouter.get('/:id', controller.detail);
  ownerRouter.put('/:id', controller.update);
  ownerRouter.delete('/:id', controller.remove);
  ownerRouter.put('/:id/invitation', controller.invite);
  ownerRouter.patch('/:id/invitation/:shareId', controller.expiry);
  ownerRouter.delete('/:id/invitation/:shareId', controller.revoke);
  ownerRouter.use(access.errors, controller.errors);
  const publicRouter = Router();
  publicRouter.get('/invitation', controller.privacy, controller.readPublic);
  publicRouter.use(controller.errors);
  return { ownerRouter, publicRouter };
}
