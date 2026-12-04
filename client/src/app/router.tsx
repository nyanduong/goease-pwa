import { rewardsTestEnabled } from '../config/rewards-test';
import { createBrowserRouter, Link } from 'react-router';
import { travelerSections } from '../config/traveler-sections';
import { AdminLayout } from '../layouts/admin-layout';
import { TravelerLayout } from '../layouts/traveler-layout';
import { AdminCatalogCreatePage } from '../features/admin-catalog/pages/admin-catalog-create-page';
import { AdminCatalogDetailPage } from '../features/admin-catalog/pages/admin-catalog-detail-page';
import { AdminCatalogEditPage } from '../features/admin-catalog/pages/admin-catalog-edit-page';
import { AdminCatalogListPage } from '../features/admin-catalog/pages/admin-catalog-list-page';
import { DetailPage } from '../features/discover/pages/detail-page';
import { DiscoverPage } from '../features/discover/pages/discover-page';
import { SearchPage } from '../features/discover/pages/search-page';
import { RecoveryPage } from '../features/identity/pages/recovery-page';
import { AccountPage } from '../features/identity/pages/account-page';
import { OutingDetailPage } from '../features/outings/pages/outing-detail-page';
import { OutingsPage } from '../features/outings/pages/outings-page';
import { PublicSharedOutingPage } from '../features/outings/pages/public-shared-outing-page';
import {
  NotFoundPage,
  RouteErrorPage,
  SectionPage,
} from '../pages/status-pages';

function AdminNotFoundPage() {
  return (
    <div className="grid gap-3 rounded-card border border-divider bg-surface p-6 shadow-card">
      <h2 className="text-section text-ink">Không tìm thấy trang quản trị</h2>
      <Link to="/admin" className="return-link">
        Về Danh mục nội dung
      </Link>
    </div>
  );
}

async function loadTripPlanner() {
  const { TripPlannerPage } =
    await import('../features/trips/pages/trip-planner-page');
  return { Component: TripPlannerPage };
}

function TripRouteLoading() {
  return (
    <p role="status" className="p-6 text-sm text-ink-secondary">
      Đang tải lịch trình…
    </p>
  );
}

export const router = createBrowserRouter([
  ...(rewardsTestEnabled
    ? ['/uu-dai', '/qua-cua-toi', '/doi-tac'].map((path) => ({
        path,
        lazy: async () => ({
          Component: (await import('../features/rewards/pages/rewards-page'))
            .RewardsPage,
        }),
        HydrateFallback: () => <p role="status">Đang tải…</p>,
        errorElement: <RouteErrorPage />,
      }))
    : []),
  {
    path: '/chia-se/chuyen-di',
    HydrateFallback: TripRouteLoading,
    lazy: async () => {
      const { SharedTripPage } =
        await import('../features/trips/pages/shared-trip-page');
      return { Component: SharedTripPage };
    },
    errorElement: <RouteErrorPage />,
  },
  {
    path: '/chia-se/loi-moi',
    element: <PublicSharedOutingPage />,
    errorElement: <RouteErrorPage />,
  },
  {
    path: '/chia-se/keo/:token',
    element: <PublicSharedOutingPage />,
    errorElement: <RouteErrorPage />,
  },
  {
    path: '/admin',
    element: <AdminLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <AdminCatalogListPage /> },
      { path: 'tao-moi', element: <AdminCatalogCreatePage /> },
      { path: 'noi-dung/:id', element: <AdminCatalogDetailPage /> },
      { path: 'noi-dung/:id/chinh-sua', element: <AdminCatalogEditPage /> },
      { path: '*', element: <AdminNotFoundPage /> },
    ],
  },
  {
    element: <TravelerLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { id: '/', index: true, element: <DiscoverPage /> },
      { id: '/tim-kiem', path: '/tim-kiem', element: <SearchPage /> },
      { id: '/kham-pha/:id', path: '/kham-pha/:id', element: <DetailPage /> },
      { id: '/di-choi', path: '/di-choi', element: <OutingsPage /> },
      {
        path: '/di-choi/chuyen-di/moi',
        lazy: loadTripPlanner,
        HydrateFallback: TripRouteLoading,
      },
      {
        path: '/di-choi/chuyen-di/:id',
        lazy: async () => {
          const { TripDetailPage } =
            await import('../features/trips/pages/trip-detail-page');
          return { Component: TripDetailPage };
        },
        HydrateFallback: TripRouteLoading,
      },
      {
        path: '/di-choi/chuyen-di/:id/chinh-sua',
        lazy: loadTripPlanner,
        HydrateFallback: TripRouteLoading,
      },
      {
        id: '/di-choi/:id',
        path: '/di-choi/:id',
        element: <OutingDetailPage />,
      },
      { id: '/toi', path: '/toi', element: <AccountPage /> },
      { path: '/quen-mat-khau', element: <RecoveryPage /> },
      { path: '/dang-nhap', element: <AccountPage mode="login" /> },
      { path: '/dang-ky', element: <AccountPage mode="register" /> },
      { path: '/xac-minh', element: <AccountPage mode="verify" /> },
      ...travelerSections
        .slice(1)
        .filter(
          (section) => section.path !== '/toi' && section.path !== '/di-choi',
        )
        .map(({ path, label }) => ({
          id: path,
          path,
          element: <SectionPage title={label} />,
        })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
