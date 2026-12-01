import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { apiBasePath } from '../../../config/api';
import { request } from '../api/identity-api';

export interface AuthAccount {
  id: string;
  email: string;
  role: string;
}

export type SessionStatus = 'loading' | 'authenticated' | 'guest' | 'error';

export type VerifyAccountResult =
  | { ok: true; account: AuthAccount }
  | { ok: false; reason: 'guest' | 'error' | 'stale' };

interface AuthSessionContextValue {
  status: SessionStatus;
  account: AuthAccount | null;
  refreshSession: () => Promise<AuthAccount | null>;
  verifyCurrentAccount: () => Promise<VerifyAccountResult>;
  logout: () => Promise<void>;
  clearSession: () => void;
}

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);
const AUTH_CHANNEL_NAME = 'goease_auth_session';
const AUTH_SYNC_STORAGE_KEY = 'goease_auth_sync_ts';

function broadcastSessionChange() {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
      ch.postMessage({ type: 'SESSION_CHANGED' });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors
  }
  try {
    window.localStorage.setItem(AUTH_SYNC_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
}

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [account, setAccount] = useState<AuthAccount | null>(null);
  const fetchGenRef = useRef(0);

  const verifyCurrentAccount =
    useCallback(async (): Promise<VerifyAccountResult> => {
      const gen = ++fetchGenRef.current;
      try {
        const res = await fetch(`${apiBasePath}/auth/me`, {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        });
        if (gen !== fetchGenRef.current) {
          return { ok: false, reason: 'stale' };
        }

        if (res.status === 401) {
          if (gen !== fetchGenRef.current) return { ok: false, reason: 'stale' };
          setAccount(null);
          setStatus('guest');
          return { ok: false, reason: 'guest' };
        }
        if (!res.ok) {
          if (gen !== fetchGenRef.current) return { ok: false, reason: 'stale' };
          setStatus((prev) => (prev === 'loading' ? 'error' : prev));
          return { ok: false, reason: 'error' };
        }
        const body = (await res.json().catch(() => null)) as {
          ok?: boolean;
          data?: AuthAccount;
        } | null;
        // Re-check generation AFTER await res.json() to fail-closed on stale body race
        if (gen !== fetchGenRef.current) {
          return { ok: false, reason: 'stale' };
        }
        if (body?.ok && body.data && typeof body.data.id === 'string') {
          setAccount(body.data);
          setStatus('authenticated');
          return { ok: true, account: body.data };
        }
        setStatus('error');
        return { ok: false, reason: 'error' };
      } catch {
        if (gen === fetchGenRef.current) {
          setStatus((prev) => (prev === 'loading' ? 'error' : prev));
        }
        return { ok: false, reason: 'error' };
      }
    }, []);

  const refreshSession = useCallback(async (): Promise<AuthAccount | null> => {
    const res = await verifyCurrentAccount();
    if (res.ok) {
      broadcastSessionChange();
      return res.account;
    }
    return null;
  }, [verifyCurrentAccount]);

  const logout = useCallback(async () => {
    await request('logout', {});
    fetchGenRef.current += 1;
    setAccount(null);
    setStatus('guest');
    broadcastSessionChange();
  }, []);

  const clearSession = useCallback(() => {
    fetchGenRef.current += 1;
    setAccount(null);
    setStatus('guest');
    broadcastSessionChange();
  }, []);

  useEffect(() => {
    void verifyCurrentAccount();

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
        channel.onmessage = () => {
          void verifyCurrentAccount();
        };
      }
    } catch {
      channel = null;
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === AUTH_SYNC_STORAGE_KEY) {
        void verifyCurrentAccount();
      }
    };
    const onFocus = () => {
      void verifyCurrentAccount();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void verifyCurrentAccount();
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      channel?.close();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [verifyCurrentAccount]);

  return (
    <AuthSessionContext.Provider
      value={{
        status,
        account,
        refreshSession,
        verifyCurrentAccount,
        logout,
        clearSession,
      }}
    >
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession() {
  const ctx = useContext(AuthSessionContext);
  if (!ctx) {
    throw new Error('useAuthSession must be used inside AuthSessionProvider');
  }
  return ctx;
}
