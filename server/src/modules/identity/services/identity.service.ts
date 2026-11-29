import { randomUUID, randomInt, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { digest, hashSecret, matches } from '../security/identity.crypto.js';
import { credentials, verification } from '../validations/identity.validation.js';
import type { IdentityRepository } from '../repositories/identity.repository.js';
import { IdentityError, type IdentityResult } from '../types/identity.types.js';
const genericRegistration =
  'Nếu thông tin phù hợp, mã xác minh đã được gửi. Hãy kiểm tra hộp thư.';
const dummyHash = await hashSecret(randomBytes(32).toString('hex'));

function reject(status: number, code: string, message: string): never {
  throw new IdentityError(status, code, message);
}
function result(status: number, body: unknown): IdentityResult {
  return { status, body };
}
export function identityService(
  pool: IdentityRepository,
  localSkipVerification: boolean,
) {
  const mail = nodemailer.createTransport({
    host: '127.0.0.1',
    port: 1025,
    secure: false,
    connectionTimeout: 3000,
    socketTimeout: 5000,
  });
  return {
    findSession(token: string) {
      return pool.findSession([digest(token), localSkipVerification]);
    },
    incrementRate(key: string) {
      return pool.incrementRate([digest(key)]);
    },
    async register(input: unknown): Promise<IdentityResult> {
      const parsed = credentials.safeParse(input);
      if (!parsed.success) {
        reject(
          400,
          'INVALID_INPUT',
          'Kiểm tra email và mật khẩu từ 6 đến 128 ký tự.',
        );
      }
      const passwordHash = await hashSecret(parsed.data.password);
      if (localSkipVerification) {
        const client = await pool.connect();
        try {
          await client.begin();
          const inserted = await client.insertAccount([
            randomUUID(),
            parsed.data.email,
            passwordHash,
          ]);
          if (inserted.rowCount)
            await client.auditLocalRegistration([inserted.rows[0].id]);
          await client.commit();
        } catch (error) {
          await client.rollback();
          throw error;
        } finally {
          client.release();
        }
        return result(202, {
          ok: true,
          data: {
            nextStep: 'login',
            message: 'Bạn có thể đăng nhập bằng thông tin đã đăng ký.',
          },
        });
      }
      // Probe delivery availability for both existing and new addresses.
      try {
        await mail.verify();
      } catch {
        reject(
          503,
          'EMAIL_UNAVAILABLE',
          'Dịch vụ email chưa sẵn sàng. Vui lòng thử lại.',
        );
      }
      const client = await pool.connect();
      const challengeId = randomUUID();
      try {
        await client.begin();
        const inserted = await client.insertAccount([
          randomUUID(),
          parsed.data.email,
          passwordHash,
        ]);
        const existing = await client.lockAccount([parsed.data.email]);
        const account = existing.rows[0];
        // A pending registration can be retried only with its original password.
        const permitted =
          inserted.rowCount ||
          (!account.verified_at &&
            (await matches(parsed.data.password, account.password_hash)));
        if (permitted) {
          const code = String(randomInt(100000, 1000000));
          await client.invalidateChallenges([account.id]);
          await client.insertChallenge([
            challengeId,
            account.id,
            await hashSecret(code),
          ]);
          await mail.sendMail({
            from: 'GoEase Local <no-reply@goease.local>',
            to: parsed.data.email,
            subject: 'Xác minh tài khoản GoEase',
            text:
              'Mã xác minh GoEase: ' +
              code +
              '\nMã có hiệu lực 10 phút. Hộp thư thử nghiệm local.',
          });
          await client.auditVerificationSent([account.id]);
        }
        await client.commit();
        return result(202, {
          ok: true,
          data: { message: genericRegistration, challengeId },
        });
      } catch {
        await client.rollback();
        reject(
          503,
          'REGISTRATION_UNAVAILABLE',
          'Chưa hoàn tất đăng ký. Vui lòng thử lại.',
        );
      } finally {
        client.release();
      }
    },
    async verify(input: unknown): Promise<IdentityResult> {
      const parsed = verification.safeParse(input);
      if (!parsed.success) {
        reject(400, 'INVALID_OTP', 'Mã không hợp lệ hoặc đã hết hạn.');
      }
      const client = await pool.connect();
      try {
        await client.begin();
        const owner = (await client.verificationOwner(parsed.data.challengeId))
          .rows[0];
        if (owner) await client.accountById(owner.user_id);
        const found = await client.lockChallenge([parsed.data.challengeId]);
        const challenge = found.rows[0];
        if (
          !challenge ||
          challenge.consumed_at ||
          challenge.attempts >= 5 ||
          new Date(challenge.expires_at).getTime() <= Date.now()
        ) {
          await client.rollback();
          reject(400, 'INVALID_OTP', 'Mã không hợp lệ hoặc đã hết hạn.');
        }
        const valid = await matches(parsed.data.code, challenge.code_hash);
        await client.incrementAttempts([challenge.id]);
        await client.auditVerification([
          challenge.user_id,
          valid ? 'email_verified' : 'verification_failed',
        ]);
        if (valid) {
          await client.consumeChallenge([challenge.id]);
          await client.verifyAccount([challenge.user_id]);
        }
        await client.commit();
        if (!valid) {
          reject(400, 'INVALID_OTP', 'Mã không hợp lệ hoặc đã hết hạn.');
        }
        return result(200, {
          ok: true,
          data: { message: 'Email đã xác minh. Bạn có thể đăng nhập.' },
        });
      } catch (error) {
        if (!(error instanceof IdentityError)) await client.rollback();
        throw error;
      } finally {
        client.release();
      }
    },
    async login(input: unknown): Promise<IdentityResult> {
      const parsed = credentials.safeParse(input);
      if (!parsed.success) {
        reject(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không hợp lệ.');
      }
      const found = await pool.findAccount([parsed.data.email]);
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
        await pool.auditLoginFailure([account?.id ?? null]);
        reject(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không hợp lệ.');
      }
      const token = randomBytes(32).toString('hex');
      const client = await pool.connect();
      try {
        await client.begin();
        const locked = (await client.accountById(account.id)).rows[0];
        if (locked.password_hash !== account.password_hash)
          reject(
            401,
            'INVALID_CREDENTIALS',
            'Email hoặc mật khẩu không hợp lệ.',
          );
        await client.insertSession([digest(token), account.id]);
        await client.auditLoginSuccess([account.id]);
        await client.commit();
      } catch (error) {
        await client.rollback();
        throw error;
      } finally {
        client.release();
      }

      return {
        token,
        ...result(200, {
          ok: true,
          data: { id: account.id, email: account.email, role: account.role },
        }),
      };
    },
    async logout(sessionToken: string): Promise<IdentityResult> {
      const client = await pool.connect();
      try {
        await client.begin();
        const ended = await client.revokeSession([digest(sessionToken)]);
        if (ended.rowCount) await client.auditLogout([ended.rows[0].user_id]);
        await client.commit();
      } catch (error) {
        await client.rollback();
        throw error;
      } finally {
        client.release();
      }

      return result(200, { ok: true, data: { message: 'Đã đăng xuất.' } });
    },
  };
}
