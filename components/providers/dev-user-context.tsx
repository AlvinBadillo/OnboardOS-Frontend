'use client';

import { ReactNode, createContext, useContext, useEffect, useMemo, useState } from 'react';

import { DEV_USER_PLACEHOLDER, DEV_USER_STORAGE_KEY } from '../../lib/dev-user';

type DevUserContextValue = {
  userId: string;
  initialized: boolean;
  setUserId: (next: string) => void;
};

const DevUserContext = createContext<DevUserContextValue | undefined>(undefined);

export function DevUserProvider({ children }: { children: ReactNode }) {
  const [userId, setUserIdState] = useState(DEV_USER_PLACEHOLDER);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    const stored = window.localStorage.getItem(DEV_USER_STORAGE_KEY);
    if (stored) setUserIdState(stored);
    setInitialized(true);
  }, []);

  const setUserId = (next: string) => {
    const normalized = next.trim();
    setUserIdState(normalized);
    window.localStorage.setItem(DEV_USER_STORAGE_KEY, normalized);
  };

  const value = useMemo(() => ({ userId, initialized, setUserId }), [userId, initialized]);

  return <DevUserContext.Provider value={value}>{children}</DevUserContext.Provider>;
}

export function useDevUser() {
  const ctx = useContext(DevUserContext);
  if (!ctx) throw new Error('useDevUser must be used inside DevUserProvider');
  return ctx;
}
