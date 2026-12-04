import { Router } from 'express';
import type { identityAccess } from '../../identity/index.js';
import type { rewardsController } from '../controllers/rewards.controller.js';
export function rewardsRoutes(
  c: ReturnType<typeof rewardsController>,
  access: ReturnType<typeof identityAccess>,
) {
  const router = Router();
  router.get('/offers', c.offers);
  router.use(access.authenticate, c.protect);
  router.get('/workspace', c.workspace);
  router.get('/wallet', c.wallet);
  router.post('/partners', access.authorizeAdmin, c.onboard);
  router.post('/invitations/:id/accept', c.accept);
  router.post('/staff', c.invite);
  router.post('/staff/:id/disable', c.disable);
  router.post('/offers', c.propose);
  router.post('/offers/:id/review', access.authorizeAdmin, c.moderate);
  router.post('/offers/:id/claim', c.claim);
  router.post('/vouchers/check', c.check);
  router.post('/redemptions', c.redeem);
  router.get('/venues/:venueId/redemptions/:id', c.receipt);
  router.use(access.errors, c.errors);
  return router;
}
