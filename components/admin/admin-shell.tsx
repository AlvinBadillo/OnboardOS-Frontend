'use client';

import { ReactNode } from 'react';

import DevUserHeader from './dev-user-header';
import AdminNav from './admin-nav';
import AdminContextNav from './admin-context-nav';
import { ToastProvider } from '../providers/toast-context';
import ProtectedGate from './protected-gate';

type AdminShellProps = {
  children: ReactNode;
};

export default function AdminShell({ children }: AdminShellProps) {
  return (
    <ToastProvider>
      <main className="admin-frame">
        <AdminNav />
        <section className="admin-main">
          <header className="topbar">
            <div className="topbar-brand">
              <p className="topbar-kicker">Medido Health</p>
              <div className="topbar-title-row">
                <h1>Onboarding Admin</h1>
                <span className="topbar-caption">Operations workspace</span>
              </div>
            </div>
            <AdminContextNav />
            <DevUserHeader profileHref="/admin/profile" />
          </header>
          <section className="workspace-main">
            <ProtectedGate
              allowedRoles={['admin']}
              title="This workspace is reserved for admin users."
              description="Use the workspace assigned to your account to continue."
            >
              {children}
            </ProtectedGate>
          </section>
        </section>
      </main>
    </ToastProvider>
  );
}
