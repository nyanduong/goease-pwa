import type { Pool } from 'pg';
import { identityAccess } from '../identity/index.js';
import { rewardsRoutes } from './routes/rewards.routes.js';
import { rewardsController } from './controllers/rewards.controller.js';
import { rewardsService } from './services/rewards.service.js';
import { rewardsRepository } from './repositories/rewards.repository.js';
export function rewardsRouter(pool: Pool) {
  return rewardsRoutes(
    rewardsController(rewardsService(rewardsRepository(pool))),
    identityAccess(pool),
  );
}
