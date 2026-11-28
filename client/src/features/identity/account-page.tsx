import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Surface } from '../../shared/ui/surface';

type Account = { id: string; email: string; role: string };
async function request(path: string, body?: unknown) {
  const response = await fetch('/api/v1/auth/' + path, {
    method: body ? 'POST' : 'GET',
    ...(body
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
    credentials: 'same-origin',
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.error?.message ?? 'Không thể kết nối. Vui lòng thử lại.',
    );
  return result.data;
}
export function AccountPage({
  mode = 'account',
}: {
  mode?: 'account' | 'login' | 'register' | 'verify' | 'admin';
}) {
  const navigate = useNavigate();
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  useEffect(() => {
    document.title = 'Tài khoản · GoEase';
    setMessage('');
    setPassword('');
    if (mode !== 'account' && mode !== 'admin') return;
    let active = true;
    setLoading(true);
    request(mode === 'admin' ? 'admin' : 'me')
      .then((data) => {
        if (active) {
          if (mode === 'admin') setMessage(data.message);
          else setAccount(data);
        }
      })
      .catch((error) => {
        if (active) {
          setAccount(null);
          setMessage(error.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode]);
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
          navigate('/dang-nhap');
          return;
        }
        sessionStorage.setItem('goease_verification', result.challengeId);
        setPassword('');
        navigate('/xac-minh');
      } else if (mode === 'verify') {
        const result = await request('verify', {
          challengeId: sessionStorage.getItem('goease_verification'),
          code,
        });
        sessionStorage.removeItem('goease_verification');
        setMessage(result.message);
        setCode('');
      } else {
        await request('login', { email, password });
        setPassword('');
        navigate('/toi');
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Kết nối thất bại. Vui lòng thử lại.',
      );
    } finally {
      setLoading(false);
    }
  }
  async function logout() {
    setLoading(true);
    try {
      await request('logout', {});
      setAccount(null);
      setMessage('Đã đăng xuất.');
    } catch {
      setMessage('Chưa đăng xuất được. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  }
  const titles = {
    account: 'Tôi',
    login: 'Đăng nhập',
    register: 'Tạo tài khoản',
    verify: 'Xác minh email',
    admin: 'Quản trị local',
  };
  return (
    <Surface className="identity-card">
      <h1 className="section-title">{titles[mode]}</h1>
      {loading && <p role="status">Đang xử lý…</p>}
      {message && <p role="status">{message}</p>}
      {mode === 'account' &&
        (account ? (
          <>
            <p className="break-all">{account.email}</p>
            <p>
              {account.role === 'local_admin' ? 'Quản trị local' : 'Traveler'}
            </p>
            {account.role === 'local_admin' && (
              <Link className="return-link" to="/admin">
                Mở khu vực Admin
              </Link>
            )}
            <button
              className="action-button"
              disabled={loading}
              onClick={logout}
            >
              Đăng xuất
            </button>
          </>
        ) : (
          !loading && (
            <div className="flex flex-wrap gap-4">
              <Link className="action-button" to="/dang-nhap">
                Đăng nhập
              </Link>
              <Link className="return-link" to="/dang-ky">
                Tạo tài khoản
              </Link>
            </div>
          )
        ))}
      {['login', 'register', 'verify'].includes(mode) && (
        <form onSubmit={submit} className="grid gap-4">
          {mode === 'verify' ? (
            <>
              <p>Nhập mã từ email. Mã có hiệu lực 10 phút.</p>
              <label>
                Mã xác minh
                <input
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Email
                <input
                  required
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label>
                Mật khẩu
                <input
                  required
                  type="password"
                  autoComplete={
                    mode === 'register' ? 'new-password' : 'current-password'
                  }
                  minLength={12}
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              {mode === 'register' && (
                <p className="text-sm text-ink-secondary">
                  Dùng mật khẩu từ 12 đến 128 ký tự.
                </p>
              )}
            </>
          )}
          <button disabled={loading} className="action-button">
            {mode === 'register'
              ? 'Đăng ký'
              : mode === 'verify'
                ? 'Xác minh'
                : 'Đăng nhập'}
          </button>
          {mode !== 'login' && (
            <Link to="/dang-nhap" className="return-link">
              Đến đăng nhập
            </Link>
          )}
          {mode !== 'register' && (
            <Link to="/dang-ky" className="return-link">
              {mode === 'verify'
                ? 'Gửi lại mã bằng thông tin đăng ký'
                : 'Tạo tài khoản'}
            </Link>
          )}
        </form>
      )}
      <Link className="return-link" to="/">
        Tiếp tục khám phá
      </Link>
    </Surface>
  );
}
