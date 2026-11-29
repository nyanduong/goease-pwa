import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { discoveryService } from '../services/discovery.service.js';
import { DiscoveryError } from '../rules/discovery.rules.js';

export function discoveryController(
  service: ReturnType<typeof discoveryService>,
) {
  const metadata: RequestHandler = async (_request, response) => {
    response.json({ ok: true, data: await service.metadata() });
  };
  const feed: RequestHandler = async (request, response) => {
    response.json({ ok: true, data: await service.feed(request.query) });
  };
  const list =
    (admin: boolean, mapOnly = false): RequestHandler =>
    async (request, response) => {
      response.json({
        ok: true,
        data: await service.list(request.query, admin, mapOnly),
      });
    };
  const detail =
    (admin: boolean): RequestHandler =>
    async (request, response) => {
      response.json({
        ok: true,
        data: await service.detail(request.params.id, admin),
      });
    };
  const create: RequestHandler = async (request, response) => {
    response.status(201).json({
      ok: true,
      data: await service.create(request.body, {
        id: response.locals.account.id,
        requestId: response.locals.requestId,
      }),
    });
  };
  const update: RequestHandler = async (request, response) => {
    response.json({
      ok: true,
      data: await service.update(request.params.id, request.body, {
        id: response.locals.account.id,
        requestId: response.locals.requestId,
      }),
    });
  };
  const source =
    (create: boolean): RequestHandler =>
    async (request, response) => {
      response.status(create ? 201 : 200).json({
        ok: true,
        data: await service.source(
          request.params.id,
          create ? null : request.params.sourceId,
          request.body,
          {
            id: response.locals.account.id,
            requestId: response.locals.requestId,
          },
        ),
      });
    };
  const action =
    (action: 'verified' | 'published' | 'unpublished'): RequestHandler =>
    async (request, response) => {
      response.json({
        ok: true,
        data: await service.action(request.params.id, action, request.body, {
          id: response.locals.account.id,
          requestId: response.locals.requestId,
        }),
      });
    };
  const audit: RequestHandler = async (request, response) => {
    response.json({
      ok: true,
      data: await service.audit(request.params.id, request.query),
    });
  };
  const protectWrites: RequestHandler = (request, _response, next) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
      (request.headers.origin !==
        (process.env.GOEASE_WEB_ORIGIN ?? 'http://localhost:5181') ||
        !request.is('application/json'))
    ) {
      throw new DiscoveryError(403, 'INVALID_ORIGIN', 'Yêu cầu không hợp lệ.');
    }
    next();
  };
  const errors: ErrorRequestHandler = (
    error: unknown,
    _request,
    response,
    next,
  ) => {
    if (error instanceof DiscoveryError) {
      response.status(error.status).json({
        ok: false,
        error: { code: error.code, message: error.message },
      });
      return;
    }
    const code =
      typeof error === 'object' && error && 'code' in error
        ? String(error.code)
        : '';
    if (['23505', '40001', '40P01'].includes(code)) {
      response.status(409).json({
        ok: false,
        error: {
          code: 'CONFLICT',
          message:
            'Nội dung hoặc nguồn đã tồn tại hay vừa thay đổi. Vui lòng tải lại.',
        },
      });
      return;
    }
    if (['23503', '23514', '23502', '22007', '22008'].includes(code)) {
      response.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_REFERENCE',
          message: 'Dữ liệu liên kết hoặc điều kiện catalog không hợp lệ.',
        },
      });
      return;
    }
    if (
      ['ECONNREFUSED', '57P01', '57P03', '08006', '08001', '53300'].includes(
        code,
      )
    ) {
      response.status(503).json({
        ok: false,
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Dữ liệu tạm thời chưa sẵn sàng. Vui lòng thử lại.',
        },
      });
      return;
    }
    next(error);
  };
  return {
    metadata,
    feed,
    list,
    detail,
    create,
    update,
    source,
    action,
    audit,
    protectWrites,
    errors,
  };
}
