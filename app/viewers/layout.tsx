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
              <h2>Viewer</h2>
              <p className="muted">Read-only workspace placeholder for viewer accounts.</p>
            </div>
            <DevUserHeader profileHref="/viewers/profile" />
          </div>
        </article>
        <ProtectedGate
          allowedRoles={['admin', 'viewer']}
          title="This workspace is reserved for viewer accounts."
          description="Use the workspace assigned to your account to continue."
        >
          {children}
        </ProtectedGate>
      </main>
    </ToastProvider>
  );
}
