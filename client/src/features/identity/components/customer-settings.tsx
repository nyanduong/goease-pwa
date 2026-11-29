import { useId, useState, type FormEvent } from 'react';
import {
  ArrowClockwiseIcon,
  CoffeeIcon,
  CompassIcon,
  ForkKnifeIcon,
  LockKeyIcon,
  PlantIcon,
  ShieldCheckIcon,
  SparkleIcon,
  SunHorizonIcon,
  UserCircleIcon,
  UsersThreeIcon,
  WavesIcon,
} from '@phosphor-icons/react';
import { request } from '../api/identity-api';
import { useCustomerProfile } from '../hooks/use-customer-profile';
import { PasswordField, StatusBanner } from './identity-ui';

const DISCOVERY_PRESETS = [
  { label: 'Ẩm thực địa phương', icon: ForkKnifeIcon, warm: false },
  { label: 'Cà phê ven sông', icon: CoffeeIcon, warm: true },
  { label: 'Chợ nổi & sông nước', icon: WavesIcon, warm: false },
  { label: 'Dạo bộ', icon: CompassIcon, warm: false },
  { label: 'Văn hóa bản địa', icon: SparkleIcon, warm: false },
  { label: 'Ngoài trời', icon: PlantIcon, warm: false },
  { label: 'Gia đình', icon: UsersThreeIcon, warm: false },
  { label: 'Cuối tuần', icon: SunHorizonIcon, warm: false },
] as const;

export function CustomerSettings({
  onPasswordChanged,
  onProfileLoaded,
}: {
  onPasswordChanged: () => void;
  onProfileLoaded?: (displayName: string) => void;
}) {
  const {
    name,
    setName,
    preferences,
    setPreferences,
    loadingProfile,
    savingProfile,
    ready,
    loadError,
    profileFeedback,
    load,
    isPresetSelected,
    togglePreset,
    saveProfile,
  } = useCustomerProfile(onProfileLoaded);
  const [currentPassword, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const nameId = useId();
  const prefId = useId();

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setSavingPassword(true);
    setPasswordFeedback(null);
    try {
      const data = await request('password', { currentPassword, password });
      setPasswordFeedback({ tone: 'success', text: data.message });
      setCurrent('');
      setPassword('');
      onPasswordChanged();
    } catch (error) {
      setPasswordFeedback({
        tone: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Không thể kết nối. Hãy thử lại.',
      });
    } finally {
      setSavingPassword(false);
    }
  }

  const busy = loadingProfile || savingProfile || savingPassword;

  return (
    <section className="grid gap-5" aria-label="Cài đặt tài khoản">
      {/* Mobile quick section navigation */}
      {ready && (
        <nav
          aria-label="Mục tài khoản"
          className="flex gap-2 overflow-x-auto pb-1 md:hidden"
        >
          <a href="#ho-so" className="hub-jump-pill">
            <UserCircleIcon size={16} aria-hidden="true" />
            <span>Hồ sơ</span>
          </a>
          <a href="#bao-mat" className="hub-jump-pill">
            <LockKeyIcon size={16} aria-hidden="true" />
            <span>Bảo mật</span>
          </a>
          <a href="#quyen-rieng-tu" className="hub-jump-pill">
            <ShieldCheckIcon size={16} aria-hidden="true" />
            <span>Quyền riêng tư</span>
          </a>
        </nav>
      )}

      {loadingProfile && <StatusBanner tone="loading">Đang xử lý…</StatusBanner>}
      {loadError && <StatusBanner tone="error">{loadError}</StatusBanner>}

      {!ready && !loadingProfile && (
        <div className="surface flex items-center justify-between gap-4">
          <p className="text-sm text-ink-secondary">
            Không thể tải dữ liệu hồ sơ từ máy chủ.
          </p>
          <button
            type="button"
            className="identity-btn-secondary shrink-0"
            onClick={load}
          >
            <ArrowClockwiseIcon size={16} aria-hidden="true" />
            <span>Tải lại hồ sơ</span>
          </button>
        </div>
      )}

      {ready && (
        <div className="grid items-start gap-5 md:grid-cols-12 lg:gap-6 xl:gap-8">
          {/* Left column: Profile & Discovery Preferences */}
          <form
            id="ho-so"
            className="surface identity-hub-card md:col-span-7 lg:col-span-7 xl:col-span-8"
            onSubmit={saveProfile}
          >
            <div className="identity-card-header">
              <span className="icon-tile" aria-hidden="true">
                <UserCircleIcon size={22} />
              </span>
              <div>
                <h2 className="identity-card-title">Thông tin cá nhân</h2>
                <p className="identity-card-subtitle">
                  Tùy chỉnh tên hiển thị và gu khám phá miền Tây của bạn
                </p>
              </div>
            </div>

            {savingProfile && (
              <StatusBanner tone="loading">Đang lưu thông tin…</StatusBanner>
            )}
            {profileFeedback && (
              <StatusBanner tone={profileFeedback.tone}>
                {profileFeedback.text}
              </StatusBanner>
            )}

            <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
              <div className="identity-field">
                <label htmlFor={nameId} className="identity-label">
                  Tên hiển thị (tùy chọn)
                </label>
                <input
                  id={nameId}
                  autoComplete="nickname"
                  maxLength={80}
                  value={name}
                  placeholder="Ví dụ: An Cần Thơ"
                  className="identity-input"
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="identity-field">
                <label htmlFor={prefId} className="identity-label">
                  Sở thích khám phá (tùy chọn)
                </label>
                <input
                  id={prefId}
                  maxLength={500}
                  value={preferences}
                  onChange={(e) => setPreferences(e.target.value)}
                  placeholder="Ví dụ: dạo bộ, ẩm thực địa phương"
                  className="identity-input"
                />
              </div>
            </div>

            <div className="grid gap-3">

              <div className="grid gap-2">
                <span className="text-xs font-medium text-ink-secondary">
                  Chọn nhanh theo chủ đề
                </span>
                <div
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label="Gợi ý sở thích khám phá"
                >
                  {DISCOVERY_PRESETS.map(({ label, icon: Icon, warm }) => {
                    const active = isPresetSelected(label);
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={active}
                        onClick={() => togglePreset(label)}
                        className={`pref-chip ${
                          active
                            ? 'pref-chip-active'
                            : warm
                              ? 'pref-chip-warm'
                              : ''
                        }`}
                      >
                        <Icon size={15} aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-xs leading-relaxed text-ink-secondary">
                Bạn có thể để trống hoặc xóa sở thích bất cứ lúc nào. Không nhập
                thông tin nhạy cảm.
              </p>
            </div>

            <div className="flex justify-end border-t border-divider pt-4">
              <button
                className="action-button w-full md:w-auto md:min-w-[160px]"
                disabled={busy}
              >
                Lưu thông tin
              </button>
            </div>
          </form>

          {/* Right column: Security & Privacy */}
          <div className="grid gap-5 md:col-span-5 lg:col-span-5 lg:gap-6 xl:col-span-4">
            <form
              id="bao-mat"
              className="surface identity-hub-card"
              onSubmit={savePassword}
            >
              <div className="identity-card-header">
                <span className="icon-tile" aria-hidden="true">
                  <LockKeyIcon size={22} />
                </span>
                <div>
                  <h2 className="identity-card-title">Đổi mật khẩu</h2>
                  <p className="identity-card-subtitle">
                    Bảo vệ tài khoản và các phiên đăng nhập
                  </p>
                </div>
              </div>

              {savingPassword && (
                <StatusBanner tone="loading">Đang cập nhật…</StatusBanner>
              )}
              {passwordFeedback && (
                <StatusBanner tone={passwordFeedback.tone}>
                  {passwordFeedback.text}
                </StatusBanner>
              )}

              <PasswordField
                label="Mật khẩu hiện tại"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrent(e.target.value)}
              />

              <PasswordField
                label="Mật khẩu mới"
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />

              <p className="text-xs leading-relaxed text-ink-secondary">
                Đổi mật khẩu sẽ đăng xuất tất cả phiên. Nếu dùng Google và chưa
                có mật khẩu, hãy dùng Quên mật khẩu ở trang đăng nhập.
              </p>

              <div className="border-t border-divider pt-4">
                <button
                  className="identity-btn-navy w-full"
                  disabled={busy}
                >
                  Đổi mật khẩu
                </button>
              </div>
            </form>

            <section
              id="quyen-rieng-tu"
              aria-label="Quyền riêng tư"
              className="surface identity-hub-card"
            >
              <div className="identity-card-header">
                <span className="icon-tile" aria-hidden="true">
                  <ShieldCheckIcon size={22} />
                </span>
                <div>
                  <h2 className="identity-card-title">Quyền riêng tư</h2>
                  <p className="identity-card-subtitle">
                    Trạng thái dữ liệu và quyền truy cập
                  </p>
                </div>
              </div>
              <ul className="grid gap-2.5 text-xs leading-relaxed text-ink-secondary">
                <li className="flex gap-2.5 rounded-field bg-canvas p-3">
                  <span
                    className="mt-1 size-1.5 shrink-0 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  <span>
                    GoEase không yêu cầu quyền vị trí hoặc thông báo để sử dụng
                    tài khoản.
                  </span>
                </li>
                <li className="flex gap-2.5 rounded-field bg-canvas p-3">
                  <span
                    className="mt-1 size-1.5 shrink-0 rounded-full bg-control-border"
                    aria-hidden="true"
                  />
                  <span>
                    Quản lý consent và xuất/xóa dữ liệu chưa khả dụng, đang chờ
                    chính sách được phê duyệt.
                  </span>
                </li>
              </ul>
            </section>
          </div>
        </div>
      )}
    </section>
  );
}
