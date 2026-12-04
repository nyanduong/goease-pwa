import { randomUUID } from 'node:crypto';
import express from 'express';
import { handleError } from './shared/errors/http-error.js';
import type {
  ApiError,
  DatabaseHealthResponse,
  HealthResponse,
} from '@goease/contracts';
import { log } from './infrastructure/logger.js';
import type { Pool } from 'pg';
import { identityRouter } from './modules/identity/index.js';
import { discoveryRouters } from './modules/discovery/index.js';
import { outingsRouters } from './modules/outings/index.js';
import { tripsRouters } from './modules/trips/index.js';
import { rewardsRouter } from './modules/rewards/index.js';

export function createApp(
  writeLog = log,
  checkDatabase?: () => Promise<void>,
  database?: Pool,
  localSkipVerification = false,
  invitationKey?: Buffer,
  rewardsTestPreview = false,
) {
  const app = express();
  app.disable('x-powered-by');
  app.use((request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    const started = performance.now();
    response.setHeader('X-Request-Id', requestId);
    response.setHeader('Cache-Control', 'no-store');

    response.once('finish', () => {
      writeLog(
        response.statusCode >= 500 ? 'error' : 'info',
        'http.completed',
        {
          requestId,
          method: request.method,
          statusCode: response.statusCode,
          durationMs: Math.round(performance.now() - started),
        },
      );
    });
    next();
  });

  app.use('/api/v1/admin/catalog', express.json({ limit: '96kb' }));
  app.use(express.json({ limit: '16kb' }));
  if (database)
    app.use('/api/v1/auth', identityRouter(database, localSkipVerification));
  if (database) {
    if (rewardsTestPreview) app.use('/api/v1/rewards', rewardsRouter(database));
    const discovery = discoveryRouters(database, localSkipVerification);
    app.use('/api/v1/discovery', discovery.publicRouter);
    app.use('/api/v1/admin/catalog', discovery.adminRouter);
    const outings = outingsRouters(
      database,
      localSkipVerification,
      invitationKey,
    );
    app.use('/api/v1/outings', outings.ownerRouter);
    app.use('/api/v1/shared/outings', outings.publicRouter);
    const trips = tripsRouters(database, localSkipVerification, invitationKey);
    app.use('/api/v1/trips', trips.ownerRouter);
    app.use('/api/v1/shared/trips', trips.publicRouter);
  } else {
    app.use(
      [
        '/api/v1/discovery',
        '/api/v1/admin/catalog',
        '/api/v1/outings',
        '/api/v1/shared/outings',
        '/api/v1/trips',
        '/api/v1/shared/trips',
      ],
      (_request, response) => {
        response.status(503).json({
          ok: false,
          error: {
            code: 'DATABASE_NOT_CONFIGURED',
            message: 'Dữ liệu ứng dụng chưa được cấu hình.',
          },
        } satisfies ApiError);
      },
    );
  }
  app.get('/api/v1/health', (_request, response) => {
    response.json({
      ok: true,
      data: { status: 'up', service: 'goease-api' },
    } satisfies HealthResponse);
  });
  app.get('/api/v1/health/db', async (_request, response) => {
    if (!checkDatabase) {
      response.status(503).json({
        ok: false,
        error: {
          code: 'DATABASE_NOT_CONFIGURED',
          message: 'No database connection is configured.',
        },
      } satisfies ApiError);
      return;
    }

    try {
      await checkDatabase();
    } catch {
      response.status(503).json({
        ok: false,
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'The database is not ready.',
        },
      } satisfies ApiError);
      return;
    }

    response.json({
      ok: true,
      data: { status: 'ready', database: 'postgresql' },
    } satisfies DatabaseHealthResponse);
  });
  app.use((_request, response) => {
    response.status(404).json({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Endpoint not found.' },
    } satisfies ApiError);
  });
  app.use(handleError);

  return app;
}
