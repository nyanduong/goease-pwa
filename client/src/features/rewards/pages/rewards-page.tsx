import { Link, useLocation } from 'react-router';
import { useEffect, useState } from 'react';
import { useAuthSession } from '../../identity/hooks/use-auth-session';
import { PartnerWorkspace } from '../components/partner-workspace';
import { OfferList, Wallet } from '../components/traveler-rewards';
import { button } from '../components/reward-ui';
const links = [
  ['/uu-dai', 'Ưu đãi'],
  ['/qua-cua-toi', 'Quà của tôi'],
  ['/doi-tac', 'Khu đối tác'],
] as const;
export function RewardsPage() {
  const { pathname } = useLocation();
  const { account, status, logout } = useAuthSession();
  const [error, setError] = useState('');
  const title = links.find(([url]) => url === pathname)?.[1] ?? 'Ưu đãi';
  useEffect(() => {
    document.title = title + ' · GoEase';
  }, [title]);
  return (
    <>
      <header className="border-b border-divider bg-surface">
        <div className="shell-width flex flex-wrap items-center justify-between gap-4 py-4">
          <Link to="/" className="brand-link">
            <img alt="" src="/brand/goease-g-32.svg" width="32" height="32" />
            GoEase
          </Link>
          <nav aria-label="Ưu đãi và đối tác" className="flex flex-wrap gap-4">
            {links.map(([url, label]) => (
              <Link
                className={
                  pathname === url
                    ? 'font-bold text-primary'
                    : 'text-ink-secondary'
                }
                key={url}
                to={url}
                aria-current={pathname === url ? 'page' : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="shell-width grid grid-cols-1 gap-5 py-6">
        <div className="rounded-hero bg-hero-surface px-6 py-6 text-on-primary md:px-9">
          <p className="text-sm text-selection-soft">
            Môi trường thử nghiệm · Cần Thơ
          </p>
          <h1 className="mt-2 text-3xl font-bold">{title}</h1>
          {account && (
            <div className="mt-4 flex flex-wrap gap-4 text-sm">
              <span>{account.email}</span>
              <button
                className="underline"
                onClick={() =>
                  void logout().catch(() => setError('Chưa đăng xuất được.'))
                }
              >
                Đăng xuất
              </button>
            </div>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {status === 'loading' ? (
          <p>Đang kiểm tra tài khoản…</p>
        ) : status === 'error' ? (
          <button className={button} onClick={() => window.location.reload()}>
            Thử tải lại phiên
          </button>
        ) : (
          <div
            className="grid min-w-0 grid-cols-1 gap-5"
            key={(account?.id ?? 'guest') + pathname}
          >
            {pathname === '/uu-dai' ? (
              <OfferList
                account={account?.id}
                traveler={account?.role === 'traveler'}
              />
            ) : !account ? (
              <Link
                className={button}
                to={'/dang-nhap?returnTo=' + encodeURIComponent(pathname)}
              >
                Đăng nhập để tiếp tục
              </Link>
            ) : pathname === '/qua-cua-toi' ? (
              <Wallet />
            ) : (
              <PartnerWorkspace
                account={account.id}
                admin={account.role === 'local_admin'}
              />
            )}
          </div>
        )}
      </main>
    </>
  );
}
