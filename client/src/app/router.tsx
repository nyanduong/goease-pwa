import { createBrowserRouter } from 'react-router';
import { travelerSections } from '../config/traveler-sections';
import { TravelerLayout } from '../layouts/traveler-layout';
import { DiscoverPage } from '../features/discover/pages/discover-page';
import { RecoveryPage } from '../features/identity/pages/recovery-page';
import { AccountPage } from '../features/identity/pages/account-page';
import {
  NotFoundPage,
  RouteErrorPage,
  SectionPage,
} from '../pages/status-pages';

export const router = createBrowserRouter([
  {
    element: <TravelerLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { id: '/', index: true, element: <DiscoverPage /> },
      { id: '/toi', path: '/toi', element: <AccountPage /> },
      { path: '/quen-mat-khau', element: <RecoveryPage /> },
      { path: '/dang-nhap', element: <AccountPage mode="login" /> },
      { path: '/dang-ky', element: <AccountPage mode="register" /> },
      { path: '/xac-minh', element: <AccountPage mode="verify" /> },
      { path: '/admin', element: <AccountPage mode="admin" /> },
      ...travelerSections
        .slice(1)
        .filter((section) => section.path !== '/toi')
        .map(({ path, label }) => ({
          id: path,
          path,
          element: <SectionPage title={label} />,
        })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
