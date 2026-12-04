import { rewardsTestEnabled } from '../config/rewards-test';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import {
  CaretLeftIcon,
  CaretRightIcon,
  ListBulletsIcon,
  ListIcon,
  PlusCircleIcon,
  ShieldWarningIcon,
  SignOutIcon,
  UserCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useAuthSession } from '../features/identity/hooks/use-auth-session';

function getAdminRouteMeta(pathname: string): {
  title: string;
  breadcrumb: string[];
} {
  if (pathname === '/admin/tao-moi') {
    return {
      title: 'Tạo nội dung mới',
      breadcrumb: ['Danh mục nội dung', 'Tạo mới'],
    };
  }
  if (pathname.endsWith('/chinh-sua')) {
    return {
      title: 'Chỉnh sửa nội dung',
      breadcrumb: ['Danh mục nội dung', 'Chi tiết', 'Chỉnh sửa'],
    };
  }
  if (pathname.startsWith('/admin/noi-dung/')) {
    return {
      title: 'Chi tiết & Xác minh nguồn',
      breadcrumb: ['Danh mục nội dung', 'Chi tiết'],
    };
  }
  if (pathname === '/admin') {
    return {
      title: 'Danh mục nội dung',
      breadcrumb: ['Danh mục nội dung'],
    };
  }
  return {
    title: 'Không tìm thấy trang quản trị',
    breadcrumb: ['Quản trị'],
  };
}

export function AdminLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { status, account, logout, verifyCurrentAccount } = useAuthSession();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const previousPath = useRef(pathname);
  const wasDrawerOpen = useRef(false);

  const meta = getAdminRouteMeta(pathname);

  useEffect(() => {
    document.title = `${meta.title} · Quản trị GoEase`;
    setDrawerOpen(false);
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      window.scrollTo(0, 0);
      mainRef.current?.focus({ preventScroll: true });
    }
  }, [pathname, meta.title]);

  useEffect(() => {
    if (!drawerOpen) {
      if (wasDrawerOpen.current) {
        wasDrawerOpen.current = false;
        menuTriggerRef.current?.focus();
      }
      return;
    }

    wasDrawerOpen.current = true;
    const drawerNode = drawerRef.current;
    const focusables = drawerNode?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    focusables?.[0]?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !drawerNode) return;
      const nodes = Array.from(
        drawerNode.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (!active || !drawerNode.contains(active) || active === first) {
          event.preventDefault();
          last?.focus();
        }
      } else if (!active || !drawerNode.contains(active) || active === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-sm font-medium text-ink-secondary">
        Đang xác thực quyền quản trị…
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <div className="grid max-w-md gap-4 rounded-card border border-divider bg-surface p-6 text-center shadow-card">
          <h1 className="text-section text-ink">
            Không thể xác thực phiên làm việc
          </h1>
          <p className="text-sm text-ink-secondary">
            Kết nối máy chủ tạm thời gián đoạn. Vui lòng thử lại.
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => void verifyCurrentAccount()}
              className="action-button"
            >
              Thử lại
            </button>
            <Link to="/" className="return-link">
              Về trang chủ
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'guest') {
    return <Navigate to="/dang-nhap" state={{ from: pathname }} replace />;
  }

  if (account?.role !== 'local_admin') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <div className="grid max-w-md gap-4 rounded-card border border-divider bg-surface p-6 text-center shadow-card">
          <div className="mx-auto grid size-12 place-items-center rounded-icon-tile bg-warm-surface text-warm-ink">
            <ShieldWarningIcon size={26} aria-hidden="true" />
          </div>
          <h1 className="text-section text-ink">
            Không có quyền truy cập khu vực quản trị
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Tài khoản hiện tại không có quyền quản trị viên để truy cập trang
            này.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <Link to="/" className="action-button">
              Về trang Khám phá
            </Link>
            <Link to="/toi" className="return-link">
              Về Tài khoản
            </Link>
          </div>
        </div>
      </div>
    );
  }

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await logout();
      navigate('/dang-nhap', { replace: true });
    } catch {
      setLogoutError('Chưa đăng xuất được. Vui lòng thử lại.');
    } finally {
      setLoggingOut(false);
    }
  }

  const isCatalogListActive =
    pathname === '/admin' || pathname.startsWith('/admin/noi-dung');
  const isCreateActive = pathname === '/admin/tao-moi';

  const navItems = [
    {
      to: '/admin',
      label: 'Danh mục nội dung',
      icon: ListBulletsIcon,
      active: isCatalogListActive,
    },
    {
      to: '/admin/tao-moi',
      label: 'Tạo nội dung mới',
      icon: PlusCircleIcon,
      active: isCreateActive,
    },
  ];

  const sidebarContent = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col justify-between bg-hero-surface text-on-primary">
      <div className="grid gap-4 p-3.5">
        {/* Brand + Collapse/Close */}
        <div className="flex items-center justify-between gap-2 px-1 py-1">
          <Link
            to="/admin"
            className="flex min-w-0 items-center gap-2.5 text-on-primary focus-visible:outline-on-primary"
          >
            <img
              src="/brand/goease-g-32.svg"
              width="32"
              height="32"
              alt=""
              className="shrink-0"
            />
            {(isMobileDrawer || !collapsed) && (
              <div className="min-w-0">
                <span className="block truncate text-base font-extrabold tracking-tight">
                  GoEase
                </span>
                <span className="block text-[11px] font-medium text-selection-soft">
                  Không gian quản trị
                </span>
              </div>
            )}
          </Link>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Đóng menu quản trị"
              className="grid size-9 place-items-center rounded-icon-tile text-selection-soft hover:bg-hero-media"
            >
              <XIcon size={20} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              className="hidden size-8 place-items-center rounded-icon-tile text-selection-soft hover:bg-hero-media lg:grid"
            >
              {collapsed ? (
                <CaretRightIcon size={16} aria-hidden="true" />
              ) : (
                <CaretLeftIcon size={16} aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {/* Navigation */}
        <nav aria-label="Điều hướng quản trị" className="grid gap-1">
          {(isMobileDrawer || !collapsed) && (
            <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-selection-soft/80 uppercase">
              Khám phá M1
            </p>
          )}
          {navItems.map(({ to, label, icon: Icon, active }) => (
            <Link
              key={to}
              to={to}
              aria-current={active ? 'page' : undefined}
              title={collapsed && !isMobileDrawer ? label : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-icon-tile px-3 text-sm transition-colors duration-150 ${
                active
                  ? 'bg-primary font-semibold text-on-primary'
                  : 'font-medium text-selection-soft hover:bg-hero-media hover:text-on-primary'
              } ${collapsed && !isMobileDrawer ? 'justify-center px-0' : ''}`}
            >
              <Icon size={20} className="shrink-0" aria-hidden="true" />
              {(isMobileDrawer || !collapsed) && (
                <span className="truncate">{label}</span>
              )}
            </Link>
          ))}
        </nav>
      </div>

      {/* Account & Logout */}
      <div className="border-t border-white/10 p-3.5">
        {(isMobileDrawer || !collapsed) && (
          <div className="mb-2.5 flex items-center gap-2.5 px-2">
            <UserCircleIcon
              size={28}
              className="shrink-0 text-selection-soft"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-on-primary">
                {account.email}
              </p>
              <p className="text-[11px] text-selection-soft">Quản trị viên</p>
            </div>
          </div>
        )}
        <button
          type="button"
          disabled={loggingOut}
          onClick={() => void handleLogout()}
          title={collapsed && !isMobileDrawer ? 'Đăng xuất' : undefined}
          className={`flex min-h-10 w-full items-center gap-2.5 rounded-icon-tile px-3 text-xs font-semibold text-selection-soft transition-colors hover:bg-hero-media hover:text-on-primary disabled:opacity-60 ${
            collapsed && !isMobileDrawer ? 'justify-center px-0' : ''
          }`}
        >
          <SignOutIcon size={18} className="shrink-0" aria-hidden="true" />
          {(isMobileDrawer || !collapsed) && (
            <span>{loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <a href="#admin-main" className="skip-link">
        Đến nội dung quản trị
      </a>

      {/* Desktop Fixed-Width Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-hero-surface lg:block ${
          collapsed ? 'w-[76px]' : 'w-64'
        } transition-[width] duration-200 motion-reduce:transition-none`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">
          {sidebarContent(false)}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu quản trị"
        >
          <div
            className="fixed inset-0 bg-hero-media/60"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-50 w-72 max-w-[85vw]" ref={drawerRef}>
            {sidebarContent(true)}
          </div>
        </div>
      )}

      {/* Right Column: Header + Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-divider bg-surface">
          <div className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                ref={menuTriggerRef}
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Mở menu quản trị"
                aria-expanded={drawerOpen}
                className="grid size-10 shrink-0 place-items-center rounded-icon-tile border border-divider bg-surface text-ink hover:bg-canvas lg:hidden"
              >
                <ListIcon size={20} aria-hidden="true" />
              </button>

              <div className="min-w-0">
                <nav
                  aria-label="Đường dẫn trang"
                  className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary"
                >
                  <span>Quản trị</span>
                  {meta.breadcrumb.map((part) => (
                    <span key={part} className="flex items-center gap-1.5">
                      <span aria-hidden="true">/</span>
                      <span className="truncate">{part}</span>
                    </span>
                  ))}
                </nav>
                <h1 className="truncate text-base font-bold text-ink sm:text-lg">
                  {meta.title}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              {!isCreateActive && (
                <Link
                  to="/admin/tao-moi"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-field bg-primary px-3.5 text-xs font-bold text-on-primary hover:opacity-95"
                >
                  <PlusCircleIcon size={16} aria-hidden="true" />
                  <span className="hidden sm:inline">Tạo nội dung</span>
                </Link>
              )}
              <div className="hidden items-center gap-2 rounded-field border border-divider bg-canvas px-3 py-1.5 text-xs md:flex">
                <span className="max-w-[160px] truncate font-medium text-ink">
                  {account.email}
                </span>
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => void handleLogout()}
                  className="font-semibold text-primary hover:underline"
                >
                  Đăng xuất
                </button>
              </div>
            </div>
          </div>
        </header>

        <main
          id="admin-main"
          ref={mainRef}
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
        >
          {logoutError && (
            <p
              role="alert"
              className="mb-4 rounded-field bg-warm-surface p-3 text-sm text-warm-ink"
            >
              {logoutError}
            </p>
          )}
          {rewardsTestEnabled && (
            <Link className="return-link" to="/doi-tac">
              Quản trị ưu đãi thử nghiệm
            </Link>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
