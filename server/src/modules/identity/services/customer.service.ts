import { randomUUID, randomInt, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { hashSecret, matches, digest } from '../security/identity.crypto.js';
import { IdentityRepository } from '../repositories/identity.repository.js';
import { IdentityError } from '../types/identity.types.js';
import {
  recoveryRequest,
  recoveryReset,
  passwordChange,
  profileUpdate,
} from '../validations/customer.validation.js';

const invalidCode = () =>
  new IdentityError(
    400,
    'INVALID_RECOVERY',
    'Mã không hợp lệ hoặc đã hết hạn. Hãy gửi lại mã.',
  );
export function customerService(repository: IdentityRepository) {
  const mail = nodemailer.createTransport({
    host: '127.0.0.1',
    port: 1025,
    secure: false,
    connectionTimeout: 3000,
    socketTimeout: 5000,
  });
  async function transaction<T>(
    operation: (client: IdentityRepository) => Promise<T>,
  ) {
    const client = await repository.connect();
    try {
      await client.begin();
      const result = await operation(client);
      await client.commit();
      return result;
    } catch (error) {
      await client.rollback();
      throw error;
    } finally {
      client.release();
    }
  }
  return {
    async requestRecovery(input: unknown) {
      const parsed = recoveryRequest.safeParse(input);
      if (!parsed.success)
        throw new IdentityError(
          400,
          'INVALID_INPUT',
          'Kiểm tra địa chỉ email.',
        );
      const challengeId = randomUUID();
      const code = String(randomInt(100000, 1000000));
      const hash = await hashSecret(code);
      try {
        // Probe for both known and unknown addresses; never fake delivery success.
        await mail.verify();
        await transaction(async (client) => {
          const account = (await client.lockAccount([parsed.data.email]))
            .rows[0];
          if (!account) return;
          await client.invalidateChallenges([account.id]);
          await client.recoveryChallenge(challengeId, account.id, hash);
          await mail.sendMail({
            from: 'GoEase Local <no-reply@goease.local>',
            to: parsed.data.email,
            subject: 'Khôi phục tài khoản GoEase',
            text: `Mã khôi phục GoEase: ${code}\nMã có hiệu lực 10 phút và chỉ dùng một lần. Hộp thư thử nghiệm local.`,
          });
          await client.audit(account.id, 'recovery_requested');
        });
      } catch {
        throw new IdentityError(
          503,
          'EMAIL_UNAVAILABLE',
          'Dịch vụ email chưa sẵn sàng. Vui lòng thử lại.',
        );
      }
      return {
        challengeId,
        message:
          'Nếu thông tin phù hợp, mã khôi phục đã được gửi. Hãy kiểm tra hộp thư.',
      };
    },
    async resetPassword(input: unknown) {
      const parsed = recoveryReset.safeParse(input);
      if (!parsed.success) throw invalidCode();
      const hash = await hashSecret(parsed.data.password);
      const valid = await transaction(async (client) => {
        const owner = (await client.recoveryOwner(parsed.data.challengeId))
          .rows[0];
        if (!owner) return false;
        // Same lock order as login/change/register: account, then challenge.
        await client.accountById(owner.user_id);
        const challenge = (await client.lockRecovery(parsed.data.challengeId))
          .rows[0];
        if (
          !challenge ||
          challenge.consumed_at ||
          challenge.attempts >= 5 ||
          new Date(challenge.expires_at).getTime() <= Date.now()
        )
          return false;
        await client.incrementAttempts([challenge.id]);
        if (!(await matches(parsed.data.code, challenge.code_hash))) {
          await client.audit(owner.user_id, 'recovery_failed');
          return false;
        }
        await client.setPassword(owner.user_id, hash, true);
        await client.invalidateChallenges([owner.user_id]);
        await client.revokeAll(owner.user_id);
        await client.audit(owner.user_id, 'password_reset');
        return true;
      });
      if (!valid) throw invalidCode();
      return {
        message:
          'Đã đặt lại mật khẩu và đăng xuất các phiên cũ. Bạn có thể đăng nhập.',
      };
    },
    async profile(id: string) {
      return (await repository.profile(id)).rows[0];
    },
    async updateProfile(id: string, input: unknown) {
      const parsed = profileUpdate.safeParse(input);
      if (!parsed.success)
        throw new IdentityError(
          400,
          'INVALID_INPUT',
          'Tên tối đa 80 ký tự; sở thích tối đa 500 ký tự.',
        );
      await transaction(async (client) => {
        await client.saveProfile(
          id,
          parsed.data.displayName,
          parsed.data.discoveryPreferences,
        );
        await client.audit(id, 'profile_updated');
      });
      return { message: 'Đã lưu thông tin của bạn.' };
    },
    async changePassword(id: string, input: unknown) {
      const parsed = passwordChange.safeParse(input);
      if (!parsed.success)
        throw new IdentityError(
          400,
          'INVALID_INPUT',
          'Mật khẩu cần từ 6 đến 128 ký tự.',
        );
      const hash = await hashSecret(parsed.data.password);
      await transaction(async (client) => {
        const account = (await client.accountById(id)).rows[0];
        if (
          !account ||
          !(await matches(parsed.data.currentPassword, account.password_hash))
        )
          throw new IdentityError(
            400,
            'INVALID_CREDENTIALS',
            'Mật khẩu hiện tại không hợp lệ.',
          );
        await client.setPassword(id, hash, false);
        await client.invalidateChallenges([id]);
        await client.revokeAll(id);
        await client.audit(id, 'password_changed');
      });
      return {
        message: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại trên các thiết bị.',
      };
    },
    async googleLogin(sub: string, email: string) {
      const unusedPassword = await hashSecret(randomBytes(32).toString('hex'));
      const token = randomBytes(32).toString('hex');
      await transaction(async (client) => {
        let account = (await client.googleAccount(sub)).rows[0];
        if (!account) {
          account = (
            await client.createGoogle(randomUUID(), email, unusedPassword, sub)
          ).rows[0];
          if (!account) account = (await client.googleAccount(sub)).rows[0];
        }
        // Never merge existing password accounts by email, even if Google's email is verified.
        if (!account)
          throw new IdentityError(
            409,
            'GOOGLE_ACCOUNT_CONFLICT',
            'Không thể đăng nhập bằng Google. Hãy dùng mật khẩu hoặc khôi phục tài khoản.',
          );
        await client.insertSession([digest(token), account.id]);
        await client.audit(account.id, 'google_login');
      });
      return token;
    },
  };
}
