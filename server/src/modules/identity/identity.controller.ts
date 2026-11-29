import { customerService } from './customer.service.js';
import { googleProvider } from './google.provider.js';
import { identityService } from './identity.service.js';
import { IdentityError } from './identity.types.js';
import type { ErrorRequestHandler } from 'express';
import type { RequestHandler } from 'express';
import type { IdentityRepository } from './identity.repository.js';

const cookieName = 'goease_session';
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};
function tokenFrom(cookie = '') {
  return (
    cookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1) ?? ''
  );
}
export function identityController(
  pool: IdentityRepository,
  localSkipVerification = false,
) {
  const service = identityService(pool, localSkipVerification);
  const customer = customerService(pool);
  const google = googleProvider();
  const fail = (
    response: Parameters<RequestHandler>[1],
    status: number,
    code: string,
    message: string,
  ) => response.status(status).json({ ok: false, error: { code, message } });
  const authenticate: RequestHandler = async (request, response, next) => {
    const token = tokenFrom(request.headers.cookie);
    const result = await service.findSession(token);
    if (!result.rowCount) {
      fail(response, 401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.');
      return;
    }
    response.locals.account = result.rows[0];
    next();
  };
  const authorizeAdmin: RequestHandler = (_request, response, next) => {
    if (response.locals.account.role !== 'local_admin') {
      fail(
        response,
        403,
        'FORBIDDEN',
        'Bạn chưa có quyền truy cập khu vực này.',
      );
      return;
    }
    next();
  };
  const protectWrites: RequestHandler = async (request, response, next) => {
    if (request.method === 'GET') {
      next();
      return;
    }
    const allowedOrigin =
      process.env.GOEASE_WEB_ORIGIN ?? 'http://localhost:5181';
    if (
      request.headers.origin !== allowedOrigin ||
      !request.is('application/json')
    ) {
      fail(response, 403, 'INVALID_ORIGIN', 'Yêu cầu không hợp lệ.');
      return;
    }
    const principal =
      typeof request.body?.email === 'string'
        ? request.body.email.trim().toLowerCase()
        : (request.body?.challengeId ??
          tokenFrom(request.headers.cookie) ??
          request.ip);
    for (const [key, limit] of [
      [request.ip ?? 'local', 100],
      [String(principal || request.ip || 'local'), 10],
    ] as const) {
      const result = await service.incrementRate(request.path + ':' + key);
      if (result.rows[0].count > limit) {
        response.setHeader('Retry-After', '900');
        fail(
          response,
          429,
          'RATE_LIMITED',
          'Bạn đã thử nhiều lần. Vui lòng thử lại sau 15 phút.',
        );
        return;
      }
    }
    next();
  };
  const register: RequestHandler = async (request, response) => {
    const outcome = await service.register(request.body);
    response.status(outcome.status).json(outcome.body);
  };
  const verify: RequestHandler = async (request, response) => {
    const outcome = await service.verify(request.body);
    response.status(outcome.status).json(outcome.body);
  };
  const login: RequestHandler = async (request, response) => {
    const outcome = await service.login(request.body);
    if (outcome.token)
      response.cookie(cookieName, outcome.token, {
        ...cookieOptions,
        maxAge: 8 * 3600 * 1000,
      });
    response.status(outcome.status).json(outcome.body);
  };
  const me: RequestHandler = (_request, response) => {
    response.json({ ok: true, data: response.locals.account });
  };
  const admin: RequestHandler = (_request, response) => {
    response.json({
      ok: true,
      data: { message: 'Quyền quản trị local đã được xác nhận.' },
    });
  };
  const logout: RequestHandler = async (request, response) => {
    const outcome = await service.logout(tokenFrom(request.headers.cookie));
    response.clearCookie(cookieName, cookieOptions);
    response.status(outcome.status).json(outcome.body);
  };

  const recover: RequestHandler = async (request, response) => {
    response
      .status(202)
      .json({ ok: true, data: await customer.requestRecovery(request.body) });
  };
  const reset: RequestHandler = async (request, response) => {
    const data = await customer.resetPassword(request.body);
    response.clearCookie(cookieName, cookieOptions);
    response.json({ ok: true, data });
  };
  const profile: RequestHandler = async (_request, response) => {
    response.json({
      ok: true,
      data: await customer.profile(response.locals.account.id),
    });
  };
  const updateProfile: RequestHandler = async (request, response) => {
    response.json({
      ok: true,
      data: await customer.updateProfile(
        response.locals.account.id,
        request.body,
      ),
    });
  };
  const changePassword: RequestHandler = async (request, response) => {
    const data = await customer.changePassword(
      response.locals.account.id,
      request.body,
    );
    response.clearCookie(cookieName, cookieOptions);
    response.json({ ok: true, data });
  };
  const providers: RequestHandler = (_request, response) => {
    response.json({ ok: true, data: { google: google.enabled } });
  };
  const googleStart: RequestHandler = async (request, response) => {
    const attempts = await service.incrementRate('google-start:' + request.ip);
    if (attempts.rows[0].count > 30) {
      response.setHeader('Retry-After', '900');
      throw new IdentityError(
        429,
        'RATE_LIMITED',
        'Vui lòng thử lại sau 15 phút.',
      );
    }
    const start = google.start();
    response.cookie('goease_oauth', start.binding, {
      ...cookieOptions,
      maxAge: 600000,
      path: '/api/v1/auth/google',
    });
    response.redirect(start.url);
  };
  const googleCallback: RequestHandler = async (request, response) => {
    const binding =
      (request.headers.cookie ?? '')
        .split(';')
        .map((p) => p.trim())
        .find((p) => p.startsWith('goease_oauth='))
        ?.slice('goease_oauth='.length) ?? '';
    response.clearCookie('goease_oauth', {
      ...cookieOptions,
      path: '/api/v1/auth/google',
    });
    try {
      if (
        typeof request.query.state !== 'string' ||
        typeof request.query.code !== 'string' ||
        request.query.error
      )
        throw new Error('Invalid callback');
      const claims = await google.complete(
        request.query.state,
        binding,
        request.query.code,
      );
      const token = await customer.googleLogin(claims.sub, claims.email);
      response.cookie(cookieName, token, {
        ...cookieOptions,
        maxAge: 8 * 3600 * 1000,
      });
      response.redirect(google.webOrigin + '/toi');
    } catch {
      response.redirect(google.webOrigin + '/dang-nhap?google=failed');
    }
  };
  const errors: ErrorRequestHandler = (error, _request, response, next) => {
    if (error instanceof IdentityError) {
      fail(response, error.status, error.code, error.message);
      return;
    }
    next(error);
  };
  return {
    recover,
    reset,
    profile,
    updateProfile,
    changePassword,
    providers,
    googleStart,
    googleCallback,
    protectWrites,
    authenticate,
    authorizeAdmin,
    register,
    verify,
    login,
    me,
    admin,
    logout,
    errors,
  };
}
