import { Router } from 'express';
import type { identityAccess } from '../../identity/index.js';
import type { outingsController } from '../controllers/outings.controller.js';

export function outingsRoutes(
  handlers: ReturnType<typeof outingsController>,
  access: ReturnType<typeof identityAccess>,
) {
  const ownerRouter = Router();
  ownerRouter.use(
    access.authenticate,
    handlers.authorizeTraveler,
    handlers.protectWrites,
  );
  ownerRouter.get('/', handlers.list);
  ownerRouter.post('/', handlers.create);
  ownerRouter.get('/:id', handlers.detail);
  ownerRouter.put('/:id', handlers.update);
  ownerRouter.delete('/:id', handlers.remove);
  ownerRouter.get('/:id/share-links', handlers.listShares);
  ownerRouter.post('/:id/share-links', handlers.createShare);
  ownerRouter.delete('/:id/share-links/:shareId', handlers.revokeShare);
  ownerRouter.get('/:id/invitation', handlers.invitationStatus);
  ownerRouter.put('/:id/invitation', handlers.ensureInvitation);
  ownerRouter.patch(
    '/:id/invitation/:shareId',
    handlers.changeInvitationExpiry,
  );
  ownerRouter.use(access.errors, handlers.errors);
  const publicRouter = Router();
  publicRouter.use(handlers.privacyHeaders);
  publicRouter.get('/invitation', handlers.publicInvitation);
  publicRouter.get('/:token', handlers.publicShare);
  publicRouter.use(handlers.errors);
  return { ownerRouter, publicRouter };
}
