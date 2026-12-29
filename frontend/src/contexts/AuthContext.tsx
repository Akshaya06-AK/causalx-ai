import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setCsrfToken } from '../api/client';
import type { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  expiresAt: string | null;
  loading: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const refreshSession = useCallback(async () => {
    try {
      const res = await api.me();
      setUser(res.user);
      setExpiresAt(res.expires_at);
    } catch {
      setUser(null);
      setExpiresAt(null);
      setCsrfToken('');
    }
  }, []);

  useEffect(() => {
    refreshSession().finally(() => setLoading(false));
  }, [refreshSession]);

  useEffect(() => {
    const onExpired = (evt: Event) => {
      const msg = (evt as CustomEvent<string>).detail || 'Your session expired. Please sign in again.';
      setUser(null);
      setExpiresAt(null);
      setCsrfToken('');
      setSessionNotice(msg);
    };
    window.addEventListener('causalx:session-expired', onExpired);
    return () => window.removeEventListener('causalx:session-expired', onExpired);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    setUser(res.user);
    setExpiresAt(res.expires_at);
    setSessionNotice(null);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear client state even if session already expired
    } finally {
      setUser(null);
      setExpiresAt(null);
      setCsrfToken('');
      setSessionNotice(null);
    }
  }, []);

  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        expiresAt,
        loading,
        sessionNotice,
        clearSessionNotice,
        login,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
