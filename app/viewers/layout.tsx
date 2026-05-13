import { ReactNode } from 'react';

import DevUserHeader from '../../components/admin/dev-user-header';
import ProtectedGate from '../../components/admin/protected-gate';
import { ToastProvider } from '../../components/providers/toast-context';

export default function ViewersLayout({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <main className="app-shell stack">
        <article className="card workspace-section">
          <div className="inline-actions spread">
            <div>
              <p className="eyebrow">Workspace</p>
              <h2>Client Member</h2>
              <p className="muted">Client-side onboarding workspace for assigned tasks and blockers.</p>
            </div>
            <DevUserHeader profileHref="/viewers/profile" />
          </div>
        </article>
        <ProtectedGate
          allowedRoles={['medido_admin', 'client_member']}
          title="This workspace is reserved for Client Member accounts."
          description="Use the workspace assigned to your account to continue."
        >
          {children}
        </ProtectedGate>
      </main>
    </ToastProvider>
  );
}
