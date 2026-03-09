'use client';

import { ReactNode } from 'react';

import DevUserHeader from './dev-user-header';
import AdminNav from './admin-nav';
import { DevUserProvider } from '../providers/dev-user-context';
import { ToastProvider } from '../providers/toast-context';
import ProtectedGate from './protected-gate';

type AdminShellProps = {
  children: ReactNode;
};

export default function AdminShell({ children }: AdminShellProps) {
  return (
    <DevUserProvider>
      <ToastProvider>
        <main className="app-shell">
          <header className="topbar">
            <div>
              <p className="eyebrow">Medido Health</p>
              <h1>Onboarding Workspace</h1>
              <p className="muted">Manage clients, templates, phases, and onboarding progress in one place.</p>
            </div>
            <DevUserHeader />
          </header>
          <AdminNav />
          <ProtectedGate>{children}</ProtectedGate>
        </main>
      </ToastProvider>
    </DevUserProvider>
  );
}
