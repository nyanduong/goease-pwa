import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { AuthSessionProvider } from './features/identity/hooks/use-auth-session';
import { LocalOutingDraftProvider } from './features/outings/hooks/use-local-outing-draft';
import { router } from './app/router';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthSessionProvider>
      <LocalOutingDraftProvider>
        <RouterProvider router={router} />
      </LocalOutingDraftProvider>
    </AuthSessionProvider>
  </StrictMode>,
);
