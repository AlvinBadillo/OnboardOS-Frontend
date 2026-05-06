import { ReactNode } from 'react';

import DevUserHeader from '../../components/admin/dev-user-header';
import ProtectedGate from '../../components/admin/protected-gate';
import { ToastProvider } from '../../components/providers/toast-context';

export default function ClientLayout({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <main className="app-shell stack">
        <article className="card workspace-section">
          <div className="inline-actions spread">
            <div>
              <p className="eyebrow">Client Dashboard</p>
              <h2>Onboarding Workspace</h2>
              <p className="muted">Client-safe view using the same admin system theme.</p>
            </div>
            <DevUserHeader profileHref="/client" />
          </div>
        </article>
        <ProtectedGate
          allowedRoles={['medido_admin']}
          allowClientLinkedUser
          title="This client workspace is restricted to client users."
          description="Use the workspace assigned to your account to continue."
          autoRedirectToLogin
        >
          {children}
        </ProtectedGate>
      </main>
    </ToastProvider>
  );
}
