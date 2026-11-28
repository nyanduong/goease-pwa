import { Router, type RequestHandler } from 'express';
import { randomUUID, randomInt, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { digest, hashSecret, matches } from './crypto.js';

const email = z.string().trim().toLowerCase().email().max(254);
const credentials = z
  .object({ email, password: z.string().min(12).max(128) })
  .strict();
const verification = z
  .object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) })
  .strict();
const genericRegistration =
  'Nếu thông tin phù hợp, mã xác minh đã được gửi. Hãy kiểm tra hộp thư.';
const dummyHash = await hashSecret(randomBytes(32).toString('hex'));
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
export function identityRouter(pool: Pool, localSkipVerification = false) {
  const router = Router();
  const mail = nodemailer.createTransport({
    host: '127.0.0.1',
    port: 1025,
    secure: false,
    connectionTimeout: 3000,
    socketTimeout: 5000,
  });
  const fail = (
    response: Parameters<RequestHandler>[1],
    status: number,
    code: string,
    message: string,
  ) => response.status(status).json({ ok: false, error: { code, message } });
  const authenticate: RequestHandler = async (request, response, next) => {
    const token = tokenFrom(request.headers.cookie);
    const result = await pool.query(
      'SELECT a.id,a.email,a.role FROM user_session s JOIN user_account a ON a.id=s.user_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND (a.verified_at IS NOT NULL OR $2)',
      [digest(token), localSkipVerification],
    );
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
  router.use(async (request, response, next) => {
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
        : (request.body?.challengeId ?? '');
    for (const [key, limit] of [
      [request.ip ?? 'local', 100],
      [String(principal), 10],
    ] as const) {
      const result = await pool.query(
        `INSERT INTO auth_rate_limit(key_hash,count,expires_at) VALUES ($1,1,now()+interval '15 minutes')
    ON CONFLICT(key_hash) DO UPDATE SET count=CASE WHEN auth_rate_limit.expires_at<now() THEN 1 ELSE auth_rate_limit.count+1 END,
    expires_at=CASE WHEN auth_rate_limit.expires_at<now() THEN now()+interval '15 minutes' ELSE auth_rate_limit.expires_at END RETURNING count`,
        [digest(request.path + ':' + key)],
      );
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
  });
  router.post('/register', async (request, response) => {
    const parsed = credentials.safeParse(request.body);
    if (!parsed.success) {
      fail(
        response,
        400,
        'INVALID_INPUT',
        'Kiểm tra email và mật khẩu từ 12 đến 128 ký tự.',
      );
      return;
    }
    const passwordHash = await hashSecret(parsed.data.password);
    if (localSkipVerification) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const inserted = await client.query(
          'INSERT INTO user_account(id,email,password_hash) VALUES ($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id',
          [randomUUID(), parsed.data.email, passwordHash],
        );
        if (inserted.rowCount)
          await client.query(
            "INSERT INTO audit_record(user_id,action) VALUES ($1,'local_registration_without_verification')",
            [inserted.rows[0].id],
          );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      response.status(202).json({
        ok: true,
        data: {
          nextStep: 'login',
          message: 'Bạn có thể đăng nhập bằng thông tin đã đăng ký.',
        },
      });
      return;
    }
    // Probe delivery availability for both existing and new addresses.
    try {
      await mail.verify();
    } catch {
      fail(
        response,
        503,
        'EMAIL_UNAVAILABLE',
        'Dịch vụ email chưa sẵn sàng. Vui lòng thử lại.',
      );
      return;
    }
    const client = await pool.connect();
    const challengeId = randomUUID();
    try {
      await client.query('BEGIN');
      const inserted = await client.query(
        'INSERT INTO user_account(id,email,password_hash) VALUES ($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id',
        [randomUUID(), parsed.data.email, passwordHash],
      );
      const existing = await client.query(
        'SELECT * FROM user_account WHERE email=$1 FOR UPDATE',
        [parsed.data.email],
      );
      const account = existing.rows[0];
      // A pending registration can be retried only with its original password.
      const permitted =
        inserted.rowCount ||
        (!account.verified_at &&
          (await matches(parsed.data.password, account.password_hash)));
      if (permitted) {
        const code = String(randomInt(100000, 1000000));
        await client.query(
          'UPDATE email_challenge SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL',
          [account.id],
        );
        await client.query(
          "INSERT INTO email_challenge(id,user_id,code_hash,expires_at) VALUES ($1,$2,$3,now()+interval '10 minutes')",
          [challengeId, account.id, await hashSecret(code)],
        );
        await mail.sendMail({
          from: 'GoEase Local <no-reply@goease.local>',
          to: parsed.data.email,
          subject: 'Xác minh tài khoản GoEase',
          text:
            'Mã xác minh GoEase: ' +
            code +
            '\nMã có hiệu lực 10 phút. Hộp thư thử nghiệm local.',
        });
        await client.query(
          "INSERT INTO audit_record(user_id,action) VALUES ($1,'verification_sent')",
          [account.id],
        );
      }
      await client.query('COMMIT');
      response.status(202).json({
        ok: true,
        data: { message: genericRegistration, challengeId },
      });
    } catch {
      await client.query('ROLLBACK');
      fail(
        response,
        503,
        'REGISTRATION_UNAVAILABLE',
        'Chưa hoàn tất đăng ký. Vui lòng thử lại.',
      );
    } finally {
      client.release();
    }
  });
  router.post('/verify', async (request, response) => {
    const parsed = verification.safeParse(request.body);
    if (!parsed.success) {
      fail(response, 400, 'INVALID_OTP', 'Mã không hợp lệ hoặc đã hết hạn.');
      return;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query(
        'SELECT * FROM email_challenge WHERE id=$1 FOR UPDATE',
        [parsed.data.challengeId],
      );
      const challenge = found.rows[0];
      if (
        !challenge ||
        challenge.consumed_at ||
        challenge.attempts >= 5 ||
        new Date(challenge.expires_at).getTime() <= Date.now()
      ) {
        await client.query('ROLLBACK');
        fail(response, 400, 'INVALID_OTP', 'Mã không hợp lệ hoặc đã hết hạn.');
        return;
      }
      const valid = await matches(parsed.data.code, challenge.code_hash);
      await client.query(
        'UPDATE email_challenge SET attempts=attempts+1 WHERE id=$1',
        [challenge.id],
      );
      await client.query(
        'INSERT INTO audit_record(user_id,action) VALUES ($1,$2)',
        [challenge.user_id, valid ? 'email_verified' : 'verification_failed'],
      );
      if (valid) {
        await client.query(
          'UPDATE email_challenge SET consumed_at=now() WHERE id=$1',
          [challenge.id],
        );
        await client.query(
          'UPDATE user_account SET verified_at=now() WHERE id=$1',
          [challenge.user_id],
        );
      }
      await client.query('COMMIT');
      if (!valid) {
        fail(response, 400, 'INVALID_OTP', 'Mã không hợp lệ hoặc đã hết hạn.');
        return;
      }
      response.json({
        ok: true,
        data: { message: 'Email đã xác minh. Bạn có thể đăng nhập.' },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });
  router.post('/login', async (request, response) => {
    const parsed = credentials.safeParse(request.body);
    if (!parsed.success) {
      fail(
        response,
        401,
        'INVALID_CREDENTIALS',
        'Email hoặc mật khẩu không hợp lệ.',
      );
      return;
    }
    const found = await pool.query(
      'SELECT * FROM user_account WHERE email=$1',
      [parsed.data.email],
    );
    const account = found.rows[0];
    const valid = await matches(
      parsed.data.password,
      account?.password_hash ?? dummyHash,
    );
    if (
      !valid ||
      !account ||
      (!account.verified_at && !localSkipVerification)
    ) {
      await pool.query(
        "INSERT INTO audit_record(user_id,action) VALUES ($1,'login_failed')",
        [account?.id ?? null],
      );
      fail(
        response,
        401,
        'INVALID_CREDENTIALS',
        'Email hoặc mật khẩu không hợp lệ.',
      );
      return;
    }
    const token = randomBytes(32).toString('hex');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "INSERT INTO user_session(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '8 hours')",
        [digest(token), account.id],
      );
      await client.query(
        "INSERT INTO audit_record(user_id,action) VALUES ($1,'login_succeeded')",
        [account.id],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    response.cookie(cookieName, token, {
      ...cookieOptions,
      maxAge: 8 * 3600 * 1000,
    });
    response.json({
      ok: true,
      data: { id: account.id, email: account.email, role: account.role },
    });
  });
  router.get('/me', authenticate, (_request, response) => {
    response.json({ ok: true, data: response.locals.account });
  });
  router.get('/admin', authenticate, authorizeAdmin, (_request, response) => {
    response.json({
      ok: true,
      data: { message: 'Quyền quản trị local đã được xác nhận.' },
    });
  });
  router.post('/logout', async (request, response) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ended = await client.query(
        'UPDATE user_session SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL RETURNING user_id',
        [digest(tokenFrom(request.headers.cookie))],
      );
      if (ended.rowCount)
        await client.query(
          "INSERT INTO audit_record(user_id,action) VALUES ($1,'logout')",
          [ended.rows[0].user_id],
        );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    response.clearCookie(cookieName, cookieOptions);
    response.json({ ok: true, data: { message: 'Đã đăng xuất.' } });
  });
  return router;
}
