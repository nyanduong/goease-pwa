import { Link, useLocation } from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  KeyIcon,
} from '@phosphor-icons/react';
import { Surface } from '../../../shared/ui/surface';
import {
  AuthBrandShowcase,
  EmailField,
  OtpField,
  PasswordField,
  StatusBanner,
} from '../components/identity-ui';
import { usePasswordRecovery } from '../hooks/use-password-recovery';
import { getSafeReturnTo, withReturnTo } from '../utils/return-to';

export function RecoveryPage() {
  const location = useLocation();
  const returnTo = getSafeReturnTo(location.search, location.state);
  const {
    email,
    setEmail,
    hasChallenge,
    code,
    setCode,
    password,
    setPassword,
    busy,
    done,
    message,
    messageTone,
    submit,
    send,
    resetChallenge,
  } = usePasswordRecovery();

  return (
    <div className="auth-shell identity-enter">
      <AuthBrandShowcase
        eyebrow="Khôi phục tài khoản"
        title="Lấy lại quyền truy cập an toàn"
        description="Chúng tôi sẽ gửi mã xác nhận một lần tới email của bạn để đặt lại mật khẩu mới."
      />

      <Surface className="auth-card">
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-primary">
            <span className="inline-flex items-center gap-1.5">
              <KeyIcon size={15} aria-hidden="true" />
              <span>
                {done
                  ? 'Hoàn tất'
                  : hasChallenge
                    ? 'Bước 2 / 2 · Đặt lại mật khẩu'
                    : 'Bước 1 / 2 · Nhập email'}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5" aria-hidden="true">
            <span className="h-1 rounded-full bg-primary" />
            <span
              className={`h-1 rounded-full transition-colors ${
                hasChallenge || done ? 'bg-primary' : 'bg-switch-track'
              }`}
            />
          </div>

          <h1 className="text-section text-ink">Khôi phục mật khẩu</h1>
          <p className="text-xs font-medium leading-relaxed text-ink-secondary">
            {done
              ? 'Mật khẩu mới đã được cập nhật.'
              : hasChallenge
                ? 'Mở email để lấy mã. Mã có hiệu lực 10 phút, dùng một lần.'
                : 'Nhập địa chỉ email đã đăng ký để nhận mã khôi phục.'}
          </p>
        </div>

        {busy && <StatusBanner tone="loading">Đang xử lý…</StatusBanner>}
        {message && <StatusBanner tone={messageTone}>{message}</StatusBanner>}

        {!done && (
          <form className="grid gap-4" onSubmit={submit}>
            <EmailField
              required
              value={email}
              disabled={hasChallenge}
              onChange={(e) => setEmail(e.target.value)}
            />

            {hasChallenge && (
              <>
                <OtpField
                  label="Mã khôi phục"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
                <PasswordField
                  label="Mật khẩu mới"
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </>
            )}

            <button className="action-button w-full" disabled={busy}>
              {hasChallenge ? 'Đặt lại mật khẩu' : 'Gửi mã khôi phục'}
            </button>

            {hasChallenge && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  className="identity-inline-link inline-flex items-center gap-1.5"
                  disabled={busy}
                  onClick={send}
                >
                  <ArrowClockwiseIcon size={15} aria-hidden="true" />
                  <span>Gửi lại mã</span>
                </button>
                <button
                  type="button"
                  className="identity-ghost-link"
                  disabled={busy}
                  onClick={resetChallenge}
                >
                  Dùng email khác
                </button>
              </div>
            )}
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4 text-xs">
          <Link
            className="identity-inline-link"
            to={withReturnTo('/dang-nhap', returnTo)}
          >
            Đến đăng nhập
          </Link>
          <Link className="identity-ghost-link" to="/">
            <span>Tiếp tục khám phá</span>
            <ArrowRightIcon size={15} aria-hidden="true" />
          </Link>
        </div>
      </Surface>
    </div>
  );
}
