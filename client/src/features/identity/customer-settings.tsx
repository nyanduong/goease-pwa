import { useEffect, useState, type FormEvent } from 'react';
import { request } from './identity-api';

export function CustomerSettings({
  onPasswordChanged,
}: {
  onPasswordChanged: () => void;
}) {
  const [name, setName] = useState('');
  const [preferences, setPreferences] = useState('');
  const [currentPassword, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  async function load() {
    setBusy(true);
    try {
      const data = await request('profile');
      setName(data.display_name);
      setPreferences(data.discovery_preferences);
      setReady(true);
      setMessage('');
    } catch {
      setMessage('Chưa tải được hồ sơ. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function save(event: FormEvent, changePassword = false) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const data = await request(
        changePassword ? 'password' : 'profile',
        changePassword
          ? { currentPassword, password }
          : { displayName: name, discoveryPreferences: preferences },
      );
      setMessage(data.message);
      if (changePassword) {
        setCurrent('');
        setPassword('');
        onPasswordChanged();
      }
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
    <section className="grid gap-4" aria-label="Cài đặt tài khoản">
      {busy && <p role="status">Đang xử lý…</p>}
      {message && <p role="status">{message}</p>}
      {!ready && !busy && (
        <button className="return-link" onClick={load}>
          Tải lại hồ sơ
        </button>
      )}
      {ready && (
        <>
          <form className="grid gap-4" onSubmit={(e) => save(e)}>
            <h2 className="section-title">Thông tin cá nhân</h2>
            <label>
              Tên hiển thị (tùy chọn)
              <input
                autoComplete="nickname"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Sở thích khám phá (tùy chọn)
              <input
                maxLength={500}
                value={preferences}
                onChange={(e) => setPreferences(e.target.value)}
                placeholder="Ví dụ: dạo bộ, ẩm thực địa phương"
              />
            </label>
            <p>
              Bạn có thể để trống hoặc xóa sở thích bất cứ lúc nào. Không nhập
              thông tin nhạy cảm.
            </p>
            <button className="action-button" disabled={busy}>
              Lưu thông tin
            </button>
          </form>
          <form className="grid gap-4" onSubmit={(e) => save(e, true)}>
            <h2 className="section-title">Đổi mật khẩu</h2>
            <label>
              Mật khẩu hiện tại
              <input
                required
                type="password"
                autoComplete="current-password"
                minLength={6}
                maxLength={128}
                value={currentPassword}
                onChange={(e) => setCurrent(e.target.value)}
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
            <p>
              Đổi mật khẩu sẽ đăng xuất tất cả phiên. Nếu dùng Google và chưa có
              mật khẩu, hãy dùng Quên mật khẩu ở trang đăng nhập.
            </p>
            <button className="action-button" disabled={busy}>
              Đổi mật khẩu
            </button>
          </form>
        </>
      )}
      <section aria-label="Quyền riêng tư" className="grid gap-2">
        <h2 className="section-title">Quyền riêng tư</h2>
        <p>
          GoEase không yêu cầu quyền vị trí hoặc thông báo để sử dụng tài khoản.
        </p>
        <p>
          Quản lý consent và xuất/xóa dữ liệu chưa khả dụng, đang chờ chính sách
          được phê duyệt.
        </p>
      </section>
    </section>
  );
}
