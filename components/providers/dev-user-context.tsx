'use client';

import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { DEV_USER_PLACEHOLDER, DEV_USER_STORAGE_KEY } from '../../lib/dev-user';
import { getCurrentUser, loginRequest, logoutRequest } from '../../lib/api';
import type { AuthUser } from '../../types';

type AuthContextValue = {
  user: AuthUser | null;
  userId: string;
  initialized: boolean;
  loading: boolean;
  isAuthenticated: boolean;
  isDevAuthEnabled: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: (options?: { redirectTo?: string }) => Promise<void>;
  refresh: () => Promise<AuthUser | null>;
  setUserId: (next: string) => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const DEV_AUTH_ENABLED = process.env.NEXT_PUBLIC_DEV_AUTH_ENABLED === 'true';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [userId, setUserIdState] = useState(DEV_USER_PLACEHOLDER);
  const [initialized, setInitialized] = useState(false);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const current = await getCurrentUser();
      setUser(current);
      setUserIdState(current.user_id);
      return current;
    } catch {
      setUser(null);
      if (!DEV_AUTH_ENABLED) setUserIdState('');
      return null;
    } finally {
      setLoading(false);
      setInitialized(true);
    }
  }, []);

  useEffect(() => {
    if (DEV_AUTH_ENABLED) {
      const stored = window.localStorage.getItem(DEV_USER_STORAGE_KEY);
      if (stored) setUserIdState(stored);
    }
    void refresh();
  }, [refresh]);

  const setUserId = (next: string) => {
    if (!DEV_AUTH_ENABLED) return;
    const normalized = next.trim();
    setUserIdState(normalized);
    if (normalized) {
      window.localStorage.setItem(DEV_USER_STORAGE_KEY, normalized);
    } else {
      window.localStorage.removeItem(DEV_USER_STORAGE_KEY);
    }
    void refresh();
  };

  async function login(email: string, password: string) {
    setLoading(true);
    try {
      const result = await loginRequest(email, password);
      setUser(result.user);
      setUserIdState(result.user.user_id);
      return result.user;
    } finally {
      setLoading(false);
      setInitialized(true);
    }
  }

  async function logout(options?: { redirectTo?: string }) {
    setLoading(true);
    try {
      await logoutRequest();
      if (options?.redirectTo && typeof window !== 'undefined') {
        window.localStorage.removeItem(DEV_USER_STORAGE_KEY);
        window.location.replace(options.redirectTo);
        return;
      }
    } finally {
      if (!options?.redirectTo) {
        setUser(null);
        setUserIdState('');
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem(DEV_USER_STORAGE_KEY);
        }
      }
      setLoading(false);
      setInitialized(true);
    }
  }

  const value = useMemo(
    () => ({
      user,
      userId,
      initialized,
      loading,
      isAuthenticated: Boolean(user),
      isDevAuthEnabled: DEV_AUTH_ENABLED,
      login,
      logout,
      refresh,
      setUserId,
    }),
    [user, userId, initialized, loading, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function DevUserProvider({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function useDevUser() {
  return useAuth();
}
