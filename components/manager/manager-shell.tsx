'use client';

import { ReactNode } from 'react';

import DevUserHeader from '../admin/dev-user-header';
import ProtectedGate from '../admin/protected-gate';
import ManagerNav from './manager-nav';
import ManagerContextNav from './manager-context-nav';
import { ToastProvider } from '../providers/toast-context';

type ManagerShellProps = {
  children: ReactNode;
};

export default function ManagerShell({ children }: ManagerShellProps) {
  return (
    <ToastProvider>
      <main className="admin-frame">
        <ManagerNav />
        <section className="admin-main">
          <header className="topbar">
            <div className="topbar-brand">
              <p className="topbar-kicker">Medido Health</p>
              <div className="topbar-title-row">
                <h1>Medido Onboarding Manager</h1>
                <span className="topbar-caption">Client ownership workspace</span>
              </div>
            </div>
            <ManagerContextNav />
            <DevUserHeader profileHref="/onboarding-manager/profile" />
          </header>
          <section className="workspace-main">
            <ProtectedGate
              allowedRoles={['medido_admin', 'medido_onboarding_manager']}
              title="This workspace is reserved for Medido Onboarding Manager users."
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
