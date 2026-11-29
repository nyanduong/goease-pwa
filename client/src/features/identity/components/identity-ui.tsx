import { useId, useState, type InputHTMLAttributes } from 'react';
import {
  CheckCircleIcon,
  CompassIcon,
  EnvelopeSimpleIcon,
  EyeIcon,
  EyeSlashIcon,
  LockKeyIcon,
  MapPinIcon,
  ShieldCheckIcon,
  SpinnerGapIcon,
  StampIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';

export function StatusBanner({
  tone,
  children,
}: {
  tone: 'loading' | 'error' | 'success' | 'info';
  children: string;
}) {
  const isError = tone === 'error';
  const Icon =
    tone === 'loading'
      ? SpinnerGapIcon
      : isError
        ? WarningCircleIcon
        : CheckCircleIcon;

  return (
    <p
      role="status"
      aria-live="polite"
      className={`identity-banner ${isError ? 'identity-banner-error' : 'identity-banner-info'}`}
    >
      <Icon
        size={18}
        weight={isError ? 'fill' : 'regular'}
        aria-hidden="true"
        className={`shrink-0 ${tone === 'loading' ? 'identity-spin' : ''}`}
      />
      <span>{children}</span>
    </p>
  );
}

export function EmailField({
  label = 'Email',
  ...props
}: { label?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const id = useId();
  return (
    <div className="identity-field">
      <label htmlFor={id} className="identity-label">
        {label}
      </label>
      <div className="identity-input-wrap">
        <EnvelopeSimpleIcon
          size={18}
          aria-hidden="true"
          className="identity-input-icon"
        />
        <input
          id={id}
          type="email"
          autoComplete="email"
          maxLength={254}
          placeholder="ten@email.com"
          className="identity-input identity-input-with-icon"
          {...props}
        />
      </div>
    </div>
  );
}

export function PasswordField({
  label,
  labelAction,
  ...props
}: {
  label: string;
  labelAction?: React.ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  return (
    <div className="identity-field">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="identity-label">
          {label}
        </label>
        {labelAction}
      </div>
      <div className="identity-input-wrap">
        <LockKeyIcon
          size={18}
          aria-hidden="true"
          className="identity-input-icon"
        />
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          minLength={6}
          maxLength={128}
          placeholder="••••••••"
          className="identity-input identity-input-with-icon identity-input-with-toggle"
          {...props}
        />
        <button
          type="button"
          className="identity-eye-btn"
          aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          aria-pressed={visible}
          onClick={() => setVisible((prev) => !prev)}
        >
          {visible ? (
            <EyeSlashIcon size={18} aria-hidden="true" />
          ) : (
            <EyeIcon size={18} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}

export function OtpField({
  label,
  ...props
}: { label: string } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'inputMode'
>) {
  const id = useId();
  return (
    <div className="identity-field">
      <label htmlFor={id} className="identity-label">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        placeholder="000000"
        className="identity-input identity-otp-input"
        {...props}
      />
    </div>
  );
}

export function AuthBrandShowcase({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <aside className="auth-showcase" aria-label="Giới thiệu GoEase">
      <div className="auth-showcase-media">
        <img
          src="/brand/e2-river-night.svg"
          alt=""
          width="358"
          height="125"
          className="auth-showcase-img"
        />
        <span className="auth-showcase-tag">Minh họa tạm</span>
      </div>
      <div className="auth-showcase-body">
        <div className="flex items-center gap-2.5">
          <img
            src="/brand/goease-g-32.svg"
            width="28"
            height="28"
            alt=""
            className="shrink-0"
          />
          <span className="text-xs font-semibold tracking-wide text-selection-soft uppercase">
            {eyebrow}
          </span>
        </div>
        <h2 className="auth-showcase-title">{title}</h2>
        <p className="auth-showcase-copy">{description}</p>
        <ul className="auth-showcase-list">
          <li>
            <span className="auth-showcase-bullet" aria-hidden="true">
              <MapPinIcon size={15} />
            </span>
            <span>Khám phá điểm đến bản địa Cần Thơ & miền Tây</span>
          </li>
          <li>
            <span className="auth-showcase-bullet" aria-hidden="true">
              <StampIcon size={15} />
            </span>
            <span>Lưu giữ sở thích và Dấu ấn hành trình cá nhân</span>
          </li>
          <li>
            <span className="auth-showcase-bullet" aria-hidden="true">
              <ShieldCheckIcon size={15} />
            </span>
            <span>Quản lý tài khoản và bảo mật phiên đăng nhập</span>
          </li>
        </ul>
      </div>
      <div className="auth-showcase-footer">
        <CompassIcon size={15} aria-hidden="true" />
        <span>River Night Weekend · Cần Thơ</span>
      </div>
    </aside>
  );
}
