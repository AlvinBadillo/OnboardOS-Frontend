'use client';

import Link from 'next/link';
import { useState } from 'react';

import { useAuth } from '../providers/dev-user-context';
import { formatRoleLabel } from '../../lib/workspace-access';
import Modal from '../ui/modal';

type ProfileViewProps = {
  workspaceHref: string;
  workspaceLabel: string;
};

export default function ProfileView({ workspaceHref, workspaceLabel }: ProfileViewProps) {
  const { user, userId, setUserId, logout, isDevAuthEnabled, loading } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function onLogout() {
    await logout({ redirectTo: '/login' });
  }

  return (
    <section className="stack">
      <article className="card workspace-section profile-hero">
        <div className="profile-hero-copy">
          <p className="eyebrow">Profile</p>
          <h2>{user?.name || 'Workspace User'}</h2>
          <p className="muted">Review your account details and end your session from one place.</p>
        </div>
        <div className="profile-hero-actions">
          <Link className="button button-secondary" href={workspaceHref}>
            Back to {workspaceLabel}
          </Link>
          <button className="button button-primary" type="button" onClick={() => setConfirmOpen(true)}>
            Log out
          </button>
        </div>
      </article>

      <article className="card workspace-section">
        <div className="profile-grid">
          <div className="profile-card">
            <span className="profile-label">Name</span>
            <strong>{user?.name || 'Unknown user'}</strong>
          </div>
          <div className="profile-card">
            <span className="profile-label">Email</span>
            <strong>{user?.email || 'No email on file'}</strong>
          </div>
          <div className="profile-card">
            <span className="profile-label">Roles</span>
            <strong>{(user?.roles || []).map(formatRoleLabel).join(', ') || 'No assigned roles'}</strong>
          </div>
          <div className="profile-card">
            <span className="profile-label">User ID</span>
            <strong className="profile-mono">{user?.user_id || 'Unavailable'}</strong>
          </div>
        </div>
      </article>

      {isDevAuthEnabled ? (
        <article className="card workspace-section">
          <div className="profile-dev-tools">
            <div>
              <p className="eyebrow">Development Auth</p>
              <h3>Working user override</h3>
              <p className="muted">Update the dev user ID here without cluttering the workspace header.</p>
            </div>
            <label className="dev-user-field profile-dev-field" htmlFor="working-user-id">
              <input
                id="working-user-id"
                aria-label="Development User ID"
                value={userId}
                onChange={(event) => setUserId(event.target.value)}
                placeholder="Paste user UUID"
              />
            </label>
          </div>
        </article>
      ) : null}

      <Modal
        open={confirmOpen}
        title="Confirm logout"
        description="You will be returned to the main login page."
        onClose={() => {
          if (!loading) setConfirmOpen(false);
        }}
      >
        <div className="stack-sm">
          <p className="muted">End the current session for {user?.email || user?.name || 'this account'}?</p>
          <div className="inline-actions">
            <button className="button button-secondary" type="button" onClick={() => setConfirmOpen(false)} disabled={loading}>
              Cancel
            </button>
            <button className="button button-primary" type="button" onClick={onLogout} disabled={loading}>
              {loading ? 'Logging out...' : 'Yes, log out'}
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
