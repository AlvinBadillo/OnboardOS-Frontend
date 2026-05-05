'use client';

import Link from 'next/link';

import { useAuth } from '../../components/providers/dev-user-context';
import { workspaceForUser } from '../../lib/workspace-access';

export default function AccessDeniedPage() {
  const { user, logout } = useAuth();
  const workspace = workspaceForUser(user);

  return (
    <main className="access-denied-page">
      <section className="access-denied-panel" aria-labelledby="access-denied-title">
        <div className="access-denied-copy">
          <p className="eyebrow">Access restricted</p>
          <h1 id="access-denied-title">You do not have permission to open this workspace.</h1>
          <p className="muted">The account you signed in with is not allowed on this route.</p>
        </div>

        <div className="access-denied-summary">
          <p className="access-denied-label">Signed in as</p>
          <p className="access-denied-value">{user?.email || user?.name || 'Unknown user'}</p>
          <p className="muted">{workspace ? `Use ${workspace.label} instead.` : 'No workspace is assigned to this account.'}</p>
        </div>

        <div className="inline-actions">
          {workspace ? (
            <Link className="button button-primary" href={workspace.href}>
              Go to my workspace
            </Link>
          ) : (
            <Link className="button button-primary" href="/login">
              Return to log in
            </Link>
          )}
          <button
            className="button"
            type="button"
            onClick={async () => {
              await logout();
              window.location.href = '/login';
            }}
          >
            Log out
          </button>
        </div>
      </section>
    </main>
  );
}
