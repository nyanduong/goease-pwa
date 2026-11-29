import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { request } from '../api/identity-api';

export interface AuthAccount {
  id: string;
  email: string;
  role: string;
}

type SessionStatus = 'loading' | 'authenticated' | 'guest';

interface AuthSessionContextValue {
  status: SessionStatus;
  account: AuthAccount | null;
  refreshSession: () => Promise<AuthAccount | null>;
  logout: () => Promise<void>;
  clearSession: () => void;
}

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [account, setAccount] = useState<AuthAccount | null>(null);

  const refreshSession = useCallback(async (): Promise<AuthAccount | null> => {
    try {
      const data = (await request('me')) as AuthAccount;
      if (data && typeof data.id === 'string' && typeof data.role === 'string') {
        setAccount(data);
        setStatus('authenticated');
        return data;
      }
      setAccount(null);
      setStatus('guest');
      return null;
    } catch {
      setAccount(null);
      setStatus('guest');
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    await request('logout', {});
    setAccount(null);
    setStatus('guest');
  }, []);

  const clearSession = useCallback(() => {
    setAccount(null);
    setStatus('guest');
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  return (
    <AuthSessionContext.Provider
      value={{ status, account, refreshSession, logout, clearSession }}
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
