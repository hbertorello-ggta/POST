import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch, jsonBody, setCsrfToken } from './api';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  authProvider: 'local' | 'ad';
  mustChangePassword: boolean;
  role: {
    code: string;
    label: string;
    isSuperadmin: boolean;
  };
}

export interface SessionPayload {
  authenticated: true;
  user: AuthUser;
  permissions: string[];
  sites: string[] | null;
  canSelectSites: boolean;
  csrfToken: string;
  expiresAt: string;
}

interface AuthContextValue {
  session: SessionPayload | null;
  loading: boolean;
  error: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refresh: () => Promise<void>;
  can: (permission: string) => boolean;
  canSite: (siteCode: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const applySession = useCallback((next: SessionPayload | null) => {
    setSession(next);
    setCsrfToken(next ? next.csrfToken : null);
    if (!next && typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem('post-zabbix-poll-interval');
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch<SessionPayload | { authenticated: false }>('/api/auth/session');
      if (res && 'authenticated' in res && res.authenticated) {
        applySession(res);
      } else {
        applySession(null);
      }
    } catch {
      applySession(null);
    } finally {
      setLoading(false);
    }
  }, [applySession]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Si una llamada cualquiera devuelve 401, la sesion dejo de ser valida.
  useEffect(() => {
    const onExpired = () => applySession(null);
    window.addEventListener('post:session-expired', onExpired);
    return () => window.removeEventListener('post:session-expired', onExpired);
  }, [applySession]);

  const login = useCallback(
    async (username: string, password: string) => {
      setError(null);
      const res = await apiFetch<SessionPayload>('/api/auth/login', {
        method: 'POST',
        body: jsonBody({ username, password }),
      });
      applySession(res);
      setLoading(false);
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      applySession(null);
      setError(null);
    }
  }, [applySession]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await apiFetch('/api/auth/password', {
        method: 'POST',
        body: jsonBody({ currentPassword, newPassword }),
      });
      await refresh();
    },
    [refresh]
  );

  const can = useCallback(
    (permission: string) => {
      if (!session) return false;
      if (session.user.role.isSuperadmin) return true;
      return session.permissions.includes(permission);
    },
    [session]
  );

  const canSite = useCallback(
    (siteCode: string) => {
      if (!session) return false;
      if (session.user.role.isSuperadmin) return true;
      return Array.isArray(session.sites) && session.sites.includes(siteCode.toUpperCase());
    },
    [session]
  );

  const value = useMemo<AuthContextValue>(
    () => ({ session, loading, error, login, logout, changePassword, refresh, can, canSite }),
    [session, loading, error, login, logout, changePassword, refresh, can, canSite]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
