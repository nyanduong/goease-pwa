import type { ErrorRequestHandler, RequestHandler } from 'express';
import {
  outingCreateResponseSchema,
  outingDeleteResponseSchema,
  outingExpectedAccountHeader,
  outingExpectedAccountIdSchema,
  outingListResponseSchema,
  outingInvitationStatusResponseSchema,
  outingInvitationResponseSchema,
  outingInvitationExpiryResponseSchema,
  outingResponseSchema,
  outingShareCreateResponseSchema,
  outingShareListResponseSchema,
  outingShareRevokeResponseSchema,
  publicOutingResponseSchema,
  publicOutingInvitationResponseSchema,
} from '@goease/contracts';
import type { outingsService } from '../services/outings.service.js';
import type { outingInvitationService } from '../services/outing-invitation.service.js';
import type { sharedOutingService } from '../services/shared-outing.service.js';
import { OutingError } from '../rules/outings.rules.js';

export function outingsController(
  service: ReturnType<typeof outingsService>,
  invitation: ReturnType<typeof outingInvitationService>,
  readShared: ReturnType<typeof sharedOutingService>,
) {
  const list: RequestHandler = async (request, response) => {
    response.json(
      outingListResponseSchema.parse({
        ok: true,
        data: await service.list(response.locals.account.id, request.query),
      }),
    );
  };
  const detail: RequestHandler = async (request, response) => {
    response.json(
      outingResponseSchema.parse({
        ok: true,
        data: await service.detail(
          response.locals.account.id,
          request.params.id,
        ),
      }),
    );
  };
  const create: RequestHandler = async (request, response) => {
    const expectedAccount = outingExpectedAccountIdSchema.safeParse(
      request.get(outingExpectedAccountHeader),
    );
    if (!expectedAccount.success)
      throw new OutingError(
        400,
        'INVALID_INPUT',
        'Thông tin xác nhận tài khoản không hợp lệ. Hãy kiểm tra lại phiên đăng nhập.',
      );
    // The header binds this draft's account context; ownership still comes only
    // from the authenticated session, including when replaying a creation key.
    if (expectedAccount.data !== response.locals.account.id)
      throw new OutingError(
        409,
        'ACCOUNT_CONTEXT_CHANGED',
        'Phiên đăng nhập đã thay đổi. Hãy kiểm tra tài khoản trước khi lưu kèo.',
      );
    const data = await service.create(request.body, {
      id: response.locals.account.id,
      requestId: response.locals.requestId,
    });
    response
      .status(data.replayed ? 200 : 201)
      .json(outingCreateResponseSchema.parse({ ok: true, data }));
  };
  const update: RequestHandler = async (request, response) => {
    response.json(
      outingResponseSchema.parse({
        ok: true,
        data: await service.update(request.params.id, request.body, {
          id: response.locals.account.id,
          requestId: response.locals.requestId,
        }),
      }),
    );
  };
  const remove: RequestHandler = async (request, response) => {
    response.json(
      outingDeleteResponseSchema.parse({
        ok: true,
        data: await service.remove(request.params.id, request.body, {
          id: response.locals.account.id,
          requestId: response.locals.requestId,
        }),
      }),
    );
  };
  const listShares: RequestHandler = async (request, response) => {
    response.json(
      outingShareListResponseSchema.parse({
        ok: true,
        data: await service.listShares(
          response.locals.account.id,
          request.params.id,
          request.query,
        ),
      }),
    );
  };
  const createShare: RequestHandler = async (request, response) => {
    const data = await service.createShare(request.params.id, request.body, {
      id: response.locals.account.id,
      requestId: response.locals.requestId,
    });
    response
      .status(201)
      .json(outingShareCreateResponseSchema.parse({ ok: true, data }));
  };
  const revokeShare: RequestHandler = async (request, response) => {
    response.json(
      outingShareRevokeResponseSchema.parse({
        ok: true,
        data: await service.revokeShare(
          request.params.id,
          request.params.shareId,
          request.body,
          {
            id: response.locals.account.id,
            requestId: response.locals.requestId,
          },
        ),
      }),
    );
  };
  const publicShare: RequestHandler = async (request, response) => {
    const { title, proposedTime, timeZone, sharedAt, expiresAt, items } =
      await readShared(request.params.token);
    response.json(
      publicOutingResponseSchema.parse({
        ok: true,
        data: { title, proposedTime, timeZone, sharedAt, expiresAt, items },
      }),
    );
  };
  const publicInvitation: RequestHandler = async (request, response) => {
    const token = /^Bearer (\S+)$/i.exec(
      request.get('Authorization') ?? '',
    )?.[1];
    response.json(
      publicOutingInvitationResponseSchema.parse({
        ok: true,
        data: await readShared(token),
      }),
    );
  };
  const invitationStatus: RequestHandler = async (request, response) => {
    response.json(
      outingInvitationStatusResponseSchema.parse({
        ok: true,
        data: await invitation.status(
          response.locals.account.id,
          request.params.id,
        ),
      }),
    );
  };
  const ensureInvitation: RequestHandler = async (request, response) => {
    const data = await invitation.ensure(request.params.id, request.body, {
      id: response.locals.account.id,
      requestId: response.locals.requestId,
    });
    response.json(outingInvitationResponseSchema.parse({ ok: true, data }));
  };
  const changeInvitationExpiry: RequestHandler = async (request, response) => {
    const data = await invitation.changeExpiry(
      request.params.id,
      request.params.shareId,
      request.body,
      { id: response.locals.account.id, requestId: response.locals.requestId },
    );
    response.json(
      outingInvitationExpiryResponseSchema.parse({ ok: true, data }),
    );
  };
  const protectWrites: RequestHandler = (request, _response, next) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
      (request.headers.origin !==
        (process.env.GOEASE_WEB_ORIGIN ?? 'http://localhost:5181') ||
        !request.is('application/json'))
    )
      throw new OutingError(403, 'INVALID_ORIGIN', 'Yêu cầu không hợp lệ.');
    next();
  };
  const authorizeTraveler: RequestHandler = (_request, response, next) => {
    if (response.locals.account.role !== 'traveler')
      throw new OutingError(
        403,
        'FORBIDDEN',
        'Kèo cá nhân dành cho tài khoản người đi chơi.',
      );
    next();
  };
  const privacyHeaders: RequestHandler = (_request, response, next) => {
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  };
  const errors: ErrorRequestHandler = (
    error: unknown,
    _request,
    response,
    next,
  ) => {
    if (error instanceof OutingError) {
      response
        .status(error.status)
        .json({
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
      response
        .status(409)
        .json({
          ok: false,
          error: {
            code: 'CONFLICT',
            message: 'Kèo vừa thay đổi. Hãy tải lại trước khi tiếp tục.',
          },
        });
      return;
    }
    if (['23503', '23514', '23502', '22007', '22008'].includes(code)) {
      response
        .status(400)
        .json({
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Lựa chọn hoặc thời gian của kèo không hợp lệ.',
          },
        });
      return;
    }
    if (
      ['ECONNREFUSED', '57P01', '57P03', '08006', '08001', '53300'].includes(
        code,
      )
    ) {
      response
        .status(503)
        .json({
          ok: false,
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Kèo tạm thời chưa tải được. Vui lòng thử lại.',
          },
        });
      return;
    }
    next(error);
  };
  return {
    list,
    detail,
    create,
    update,
    remove,
    listShares,
    createShare,
    revokeShare,
    publicShare,
    publicInvitation,
    invitationStatus,
    ensureInvitation,
    changeInvitationExpiry,
    protectWrites,
    authorizeTraveler,
    privacyHeaders,
    errors,
  };
}
