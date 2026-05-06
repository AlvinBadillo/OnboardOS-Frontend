import { ReactNode } from 'react';

import DevUserHeader from '../../components/admin/dev-user-header';
import ProtectedGate from '../../components/admin/protected-gate';
import { ToastProvider } from '../../components/providers/toast-context';

export default function AccountManagerLayout({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <main className="app-shell stack">
        <article className="card workspace-section">
          <div className="inline-actions spread">
            <div>
              <p className="eyebrow">Workspace</p>
              <h2>Client Admin</h2>
              <p className="muted">Reserved for client-side administrative operations.</p>
            </div>
            <DevUserHeader profileHref="/account-manager/profile" />
          </div>
        </article>
        <ProtectedGate
          allowedRoles={['medido_admin', 'client_admin']}
          title="This workspace is reserved for Client Admin users."
          description="Use the workspace assigned to your account to continue."
        >
          {children}
        </ProtectedGate>
      </main>
    </ToastProvider>
  );
}
