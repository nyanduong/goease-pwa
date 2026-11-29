import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Surface } from '../../shared/ui/surface';
import { request } from './identity-api';

export function RecoveryPage() {
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState('');
  async function send() {
    setBusy(true);
    setMessage('');
    try {
      const data = await request('recovery', { email });
      setChallenge(data.challengeId);
      setCode('');
      setMessage(data.message);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Không thể kết nối. Hãy thử lại.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!challenge) {
      await send();
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const data = await request('recovery/reset', {
        challengeId: challenge,
        code,
        password,
      });
      setMessage(data.message);
      setDone(true);
      setCode('');
      setPassword('');
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Không thể kết nối. Hãy thử lại.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Surface className="identity-card">
      <h1 className="section-title">Khôi phục mật khẩu</h1>
      {message && <p role="status">{message}</p>}
      {busy && <p role="status">Đang xử lý…</p>}
      {!done && (
        <form className="grid gap-4" onSubmit={submit}>
          <label>
            Email
            <input
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              disabled={!!challenge}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {challenge && (
            <>
              <p>Mở email để lấy mã. Mã có hiệu lực 10 phút, dùng một lần.</p>
              <label>
                Mã khôi phục
                <input
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <label>
                Mật khẩu mới
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            </>
          )}
          <button className="action-button" disabled={busy}>
            {challenge ? 'Đặt lại mật khẩu' : 'Gửi mã khôi phục'}
          </button>
          {challenge && (
            <>
              <button
                type="button"
                className="return-link"
                disabled={busy}
                onClick={send}
              >
                Gửi lại mã
              </button>
              <button
                type="button"
                className="return-link"
                disabled={busy}
                onClick={() => {
                  setChallenge('');
                  setCode('');
                  setPassword('');
                  setMessage('');
                }}
              >
                Dùng email khác
              </button>
            </>
          )}
        </form>
      )}
      <Link className="return-link" to="/dang-nhap">
        Đến đăng nhập
      </Link>
      <Link className="return-link" to="/">
        Tiếp tục khám phá
      </Link>
    </Surface>
  );
}
