import { ReactNode } from 'react';

import DevUserHeader from '../../components/admin/dev-user-header';
import ProtectedGate from '../../components/admin/protected-gate';
import { DevUserProvider } from '../../components/providers/dev-user-context';
import { ToastProvider } from '../../components/providers/toast-context';

export default function ClientLayout({ children }: { children: ReactNode }) {
  return (
    <DevUserProvider>
      <ToastProvider>
        <main className="app-shell stack">
          <article className="card workspace-section">
            <div className="inline-actions spread">
              <div>
                <p className="eyebrow">Client Dashboard</p>
                <h2>Onboarding Workspace</h2>
                <p className="muted">Client-safe view using the same admin system theme.</p>
              </div>
              <DevUserHeader />
            </div>
          </article>
          <ProtectedGate>{children}</ProtectedGate>
        </main>
      </ToastProvider>
    </DevUserProvider>
  );
}
