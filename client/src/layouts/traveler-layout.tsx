import { rewardsTestEnabled } from '../config/rewards-test';
import { useEffect, useRef } from 'react';
import { Link, Navigate, Outlet, useLocation, useMatches } from 'react-router';
import { travelerSections } from '../config/traveler-sections';
import { useAuthSession } from '../features/identity/hooks/use-auth-session';

export function TravelerLayout() {
  const { pathname, search } = useLocation();
  const { status, account } = useAuthSession();
  const activePath = useMatches().at(-1)?.id;
  const isDiscoverRoute =
    activePath === '/' ||
    activePath === '/tim-kiem' ||
    activePath === '/kham-pha/:id';
  const isOutingsRoute =
    activePath === '/di-choi' ||
    activePath === '/di-choi/:id' ||
    pathname.startsWith('/di-choi/chuyen-di/');
  const navActivePath = isDiscoverRoute
    ? '/'
    : isOutingsRoute
      ? '/di-choi'
      : activePath;
  const activeSection = travelerSections.find(
    ({ path }) => path === navActivePath,
  );

  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);

  useEffect(() => {
    document.title =
      activePath === '/tim-kiem'
        ? 'Tìm kiếm · GoEase'
        : activePath === '/kham-pha/:id'
          ? 'Chi tiết · GoEase'
          : activeSection
            ? `${activeSection.label} · GoEase`
            : [
                  '/dang-nhap',
                  '/dang-ky',
                  '/xac-minh',
                  '/quen-mat-khau',
                  '/admin',
                ].includes(pathname)
              ? pathname === '/admin'
                ? 'Admin Catalog · GoEase'
                : 'Tài khoản · GoEase'
              : 'Không tìm thấy trang · GoEase';
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname, activePath, activeSection]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-sm font-medium text-ink-secondary">
        Đang kiểm tra phiên làm việc…
      </div>
    );
  }

  if (status === 'authenticated' && account?.role === 'local_admin') {
    const partnerLogin =
      rewardsTestEnabled &&
      pathname === '/dang-nhap' &&
      new URLSearchParams(search).get('returnTo') === '/doi-tac';
    return <Navigate to={partnerLogin ? '/doi-tac' : '/admin'} replace />;
  }

  return (
    <>
      <a href="#main" className="skip-link">
        Đến nội dung chính
      </a>
      <header className="traveler-header">
        <div className="shell-width flex min-h-14 items-center justify-between gap-5">
          <Link to="/" className="brand-link">
            <img src="/brand/goease-g-32.svg" width="32" height="32" alt="" />
            <span>GoEase</span>
          </Link>
          <nav aria-label="Điều hướng chính" className="traveler-nav">
            {travelerSections.map(({ path, label, icon: Icon }) => (
              <Link
                key={path}
                to={path}
                aria-current={path === navActivePath ? 'page' : undefined}
              >
                <Icon size={22} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main
        id="main"
        className="shell-width traveler-main"
        tabIndex={-1}
        ref={main}
      >
        <Outlet />
      </main>
    </>
  );
}
