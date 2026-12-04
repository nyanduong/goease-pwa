import { rewardsTestEnabled } from '../../../config/rewards-test';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  ArrowRightIcon,
  KeyIcon,
  ShieldCheckIcon,
  SignOutIcon,
  UserIcon,
} from '@phosphor-icons/react';
import { Surface } from '../../../shared/ui/surface';
import { CustomerSettings } from '../components/customer-settings';
import { request } from '../api/identity-api';
import {
  AuthBrandShowcase,
  EmailField,
  OtpField,
  PasswordField,
  StatusBanner,
} from '../components/identity-ui';
import { useAuthSession } from '../hooks/use-auth-session';
import { getInitials } from '../utils/get-initials';
import { getSafeReturnTo, withReturnTo } from '../utils/return-to';

type Account = { id: string; email: string; role: string };

export function AccountPage({
  mode = 'account',
}: {
  mode?: 'account' | 'login' | 'register' | 'verify' | 'admin';
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshSession, logout: sessionLogout, clearSession } =
    useAuthSession();
  const [account, setAccount] = useState<Account | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [messageTone, setMessageTone] = useState<'info' | 'error' | 'success'>(
    'info',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    request('providers')
      .then((data) => setGoogle(data.google === true))
      .catch(() => setGoogle(false));
  }, []);

  useEffect(() => {
    document.title = 'Tài khoản · GoEase';
    const googleFailed =
      new URLSearchParams(location.search).get('google') === 'failed';
    if (googleFailed) {
      setMessage(
        'Không thể đăng nhập bằng Google. Hãy thử lại, dùng mật khẩu hoặc khôi phục tài khoản.',
      );
      setMessageTone('error');
    } else {
      setMessage('');
      setMessageTone('info');
    }
    setPassword('');
    if (mode !== 'account' && mode !== 'admin') return;
    let active = true;
    setLoading(true);
    request(mode === 'admin' ? 'admin' : 'me')
      .then((data) => {
        if (active) {
          if (mode === 'admin') {
            setMessage(data.message);
            setMessageTone('success');
          } else {
            setAccount(data);
          }
        }
      })
      .catch((error) => {
        if (active) {
          setAccount(null);
          setMessage(error.message);
          setMessageTone('info');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  const returnTo = getSafeReturnTo(location.search, location.state);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setMessage('');
    try {
      if (mode === 'register') {
        const result = await request('register', { email, password });
        if (result.nextStep === 'login') {
          sessionStorage.removeItem('goease_verification');
          setPassword('');
          navigate(withReturnTo('/dang-nhap', returnTo), {
            state: returnTo ? { from: returnTo } : undefined,
          });
          return;
        }
        sessionStorage.setItem('goease_verification', result.challengeId);
        setPassword('');
        navigate(withReturnTo('/xac-minh', returnTo), {
          state: returnTo ? { from: returnTo } : undefined,
        });
      } else if (mode === 'verify') {
        const result = await request('verify', {
          challengeId: sessionStorage.getItem('goease_verification'),
          code,
        });
        sessionStorage.removeItem('goease_verification');
        setMessage(result.message);
        setMessageTone('success');
        setCode('');
      } else {
        await request('login', { email, password });
        setPassword('');
        const signedIn = await refreshSession();
        if (signedIn?.role === 'local_admin') {
          navigate(
            returnTo &&
              (returnTo.startsWith('/admin') ||
                (rewardsTestEnabled &&
                  returnTo === '/doi-tac'))
              ? returnTo
              : '/admin',
            { replace: true },
          );
        } else {
          navigate(
            returnTo && !returnTo.startsWith('/admin') ? returnTo : '/toi',
            { replace: true },
          );
        }
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Kết nối thất bại. Vui lòng thử lại.',
      );
      setMessageTone('error');
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    setLoading(true);
    try {
      await sessionLogout();
      setAccount(null);
      setDisplayName('');
      setMessage('Đã đăng xuất.');
      setMessageTone('success');
    } catch {
      setMessage('Chưa đăng xuất được. Vui lòng thử lại.');
      setMessageTone('error');
    } finally {
      setLoading(false);
    }
  }

  if (mode === 'account') {
    if (account) {
      const initials = getInitials(displayName, account.email);
      const roleLabel =
        account.role === 'local_admin' ? 'Quản trị local' : 'Traveler';

      return (
        <div className="grid gap-5 identity-enter">
          <section className="account-hero-card" aria-label="Tổng quan tài khoản">
            <div className="account-hero-top">
              <div className="flex min-w-0 items-center gap-4">
                <div className="account-avatar" aria-hidden="true">
                  {initials}
                </div>
                <div className="min-w-0 grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-hero text-on-primary">Tôi</h1>
                    <span className="account-role-badge">{roleLabel}</span>
                  </div>
                  <p className="truncate text-sm font-semibold text-on-primary">
                    {displayName.trim() || account.email.split('@')[0]}
                  </p>
                  <p className="text-xs text-selection-soft [overflow-wrap:anywhere]">
                    {account.email}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {rewardsTestEnabled && (
                  <Link className="account-hero-link" to="/qua-cua-toi">
                    Quà của tôi
                  </Link>
                )}
                <Link className="account-hero-link" to="/di-choi">
                  <span>Kèo Đi chơi của tôi</span>
                </Link>
                {account.role === 'local_admin' && (
                  <Link className="account-hero-link" to="/admin">
                    <ShieldCheckIcon size={16} aria-hidden="true" />
                    <span>Mở khu vực Admin</span>
                  </Link>
                )}
                <button
                  className="account-logout-btn"
                  disabled={loading}
                  onClick={logout}
                >
                  <SignOutIcon size={16} aria-hidden="true" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            </div>
          </section>

          {loading && <StatusBanner tone="loading">Đang xử lý…</StatusBanner>}
          {message && <StatusBanner tone={messageTone}>{message}</StatusBanner>}

          <CustomerSettings
            onProfileLoaded={(loadedName) => setDisplayName(loadedName)}
            onPasswordChanged={() => {
              clearSession();
              setAccount(null);
              setDisplayName('');
              setMessage('Đã đổi mật khẩu. Vui lòng đăng nhập lại.');
              setMessageTone('success');
            }}
          />

          <div className="flex justify-center pt-1">
            <Link className="identity-ghost-link" to="/">
              <span>Tiếp tục khám phá</span>
              <ArrowRightIcon size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="auth-shell identity-enter">
        <AuthBrandShowcase
          eyebrow="Tài khoản GoEase"
          title="Hành trình miền Tây theo cách của bạn"
          description="Đăng nhập để lưu sở thích khám phá, quản lý hồ sơ cá nhân và đồng bộ trải nghiệm trên GoEase."
        />
        <Surface className="auth-card">
          <div className="grid gap-2">
            <div className="flex items-center gap-2.5">
              <span className="icon-tile" aria-hidden="true">
                <UserIcon size={20} />
              </span>
              <div>
                <h1 className="text-section text-ink">Tôi</h1>
                <p className="text-xs font-medium text-ink-secondary">
                  Trung tâm tài khoản cá nhân GoEase
                </p>
              </div>
            </div>
          </div>

          {loading && <StatusBanner tone="loading">Đang xử lý…</StatusBanner>}
          {message && <StatusBanner tone={messageTone}>{message}</StatusBanner>}

          {!loading && (
            <div className="grid gap-3 pt-1">
              <Link className="action-button w-full" to="/dang-nhap">
                Đăng nhập
              </Link>
              <Link className="identity-btn-secondary w-full" to="/dang-ky">
                Tạo tài khoản
              </Link>
            </div>
          )}

          <div className="border-t border-divider pt-4">
            <Link className="identity-ghost-link" to="/">
              <span>Tiếp tục khám phá</span>
              <ArrowRightIcon size={16} aria-hidden="true" />
            </Link>
          </div>
        </Surface>
      </div>
    );
  }

  if (mode === 'admin') {
    return (
      <div className="mx-auto w-full max-w-[560px] identity-enter">
        <Surface className="auth-card">
          <div className="identity-card-header">
            <span className="icon-tile" aria-hidden="true">
              <ShieldCheckIcon size={22} />
            </span>
            <div>
              <h1 className="text-section text-ink">Quản trị local</h1>
              <p className="text-xs font-medium text-ink-secondary">
                Kiểm chứng quyền truy cập quản trị hệ thống
              </p>
            </div>
          </div>

          {loading && <StatusBanner tone="loading">Đang xử lý…</StatusBanner>}
          {message && <StatusBanner tone={messageTone}>{message}</StatusBanner>}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4">
            <Link className="identity-ghost-link" to="/toi">
              <span>Quay lại Tôi</span>
            </Link>
            <Link className="identity-ghost-link" to="/">
              <span>Tiếp tục khám phá</span>
              <ArrowRightIcon size={16} aria-hidden="true" />
            </Link>
          </div>
        </Surface>
      </div>
    );
  }

  const titles = {
    login: 'Đăng nhập',
    register: 'Tạo tài khoản',
    verify: 'Xác minh email',
  };

  const subtitles = {
    login: 'Chào mừng bạn quay lại với GoEase Cần Thơ.',
    register: 'Chỉ mất vài bước để bắt đầu hành trình bản địa.',
    verify: 'Nhập mã 6 chữ số đã gửi tới hộp thư của bạn.',
  };

  return (
    <div className="auth-shell identity-enter">
      <AuthBrandShowcase
        eyebrow="River Night Weekend"
        title={
          mode === 'register'
            ? 'Bắt đầu hành trình khám phá miền Tây'
            : mode === 'verify'
              ? 'Xác thực email để bảo vệ tài khoản'
              : 'Khám phá Cần Thơ & miền Tây cùng GoEase'
        }
        description="Nền tảng khám phá, trải nghiệm và nhận quyền lợi khi du lịch miền Tây."
      />

      <Surface className="auth-card">
        {(mode === 'login' || mode === 'register') && (
          <div
            className="auth-mode-switch"
            role="navigation"
            aria-label="Chuyển đổi đăng nhập và đăng ký"
          >
            <Link
              to={withReturnTo('/dang-nhap', returnTo)}
              className={`auth-mode-tab ${mode === 'login' ? 'auth-mode-tab-active' : ''}`}
              aria-current={mode === 'login' ? 'page' : undefined}
            >
              Đăng nhập
            </Link>
            <Link
              to={withReturnTo('/dang-ky', returnTo)}
              className={`auth-mode-tab ${mode === 'register' ? 'auth-mode-tab-active' : ''}`}
              aria-current={mode === 'register' ? 'page' : undefined}
            >
              Tạo tài khoản
            </Link>
          </div>
        )}

        <div className="grid gap-1">
          {mode === 'verify' && (
            <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-primary">
              <KeyIcon size={15} aria-hidden="true" />
              <span>Bước xác minh bảo mật</span>
            </div>
          )}
          <h1 className="text-section text-ink">{titles[mode]}</h1>
          <p className="text-xs font-medium leading-relaxed text-ink-secondary">
            {subtitles[mode]}
          </p>
        </div>

        {loading && <StatusBanner tone="loading">Đang xử lý…</StatusBanner>}
        {message && <StatusBanner tone={messageTone}>{message}</StatusBanner>}

        {(mode === 'login' || mode === 'register') && google && (
          <div className="grid gap-3">
            <a
              className="identity-btn-secondary w-full"
              href="/api/v1/auth/google/start"
            >
              Tiếp tục với Google
            </a>
            <div className="auth-divider">
              <span>hoặc dùng email</span>
            </div>
          </div>
        )}

        <form onSubmit={submit} className="grid gap-4">
          {mode === 'verify' ? (
            <>
              <p className="rounded-field bg-canvas p-3 text-xs leading-relaxed text-ink-secondary">
                Nhập mã từ email. Mã có hiệu lực 10 phút.
              </p>
              <OtpField
                label="Mã xác minh"
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </>
          ) : (
            <>
              <EmailField
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <PasswordField
                label="Mật khẩu"
                required
                autoComplete={
                  mode === 'register' ? 'new-password' : 'current-password'
                }
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                labelAction={
                  mode === 'login' ? (
                    <Link
                      className="identity-inline-link"
                      to={withReturnTo('/quen-mat-khau', returnTo)}
                    >
                      Quên mật khẩu?
                    </Link>
                  ) : undefined
                }
              />
              {mode === 'register' && (
                <p className="text-xs text-ink-secondary">
                  Dùng mật khẩu từ 6 đến 128 ký tự.
                </p>
              )}
            </>
          )}

          <button disabled={loading} className="action-button w-full">
            {mode === 'register'
              ? 'Đăng ký'
              : mode === 'verify'
                ? 'Xác minh'
                : 'Đăng nhập'}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {mode !== 'login' && (
              <Link
                to={withReturnTo('/dang-nhap', returnTo)}
                className="identity-inline-link"
              >
                Đến đăng nhập
              </Link>
            )}
            {mode !== 'register' && (
              <Link
                to={withReturnTo('/dang-ky', returnTo)}
                className="identity-inline-link"
              >
                {mode === 'verify'
                  ? 'Gửi lại mã bằng thông tin đăng ký'
                  : 'Tạo tài khoản'}
              </Link>
            )}
          </div>
          <Link className="identity-ghost-link" to="/">
            <span>Tiếp tục khám phá</span>
            <ArrowRightIcon size={15} aria-hidden="true" />
          </Link>
        </div>
      </Surface>
    </div>
  );
}
