'use client';

import { ReactNode, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

import { useAuth } from '../providers/dev-user-context';
import { canAccessWorkspace } from '../../lib/workspace-access';

type ProtectedGateProps = {
  children: ReactNode;
  allowedRoles: string[];
  title: string;
  description: string;
  allowClientLinkedUser?: boolean;
  autoRedirectToLogin?: boolean;
};

export default function ProtectedGate({
  children,
  allowedRoles,
  title,
  description,
  allowClientLinkedUser = false,
  autoRedirectToLogin = false,
}: ProtectedGateProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { initialized, isAuthenticated, user, logout } = useAuth();
  const allowed = canAccessWorkspace(user, allowedRoles, { allowClientLinkedUser });

  useEffect(() => {
    if (!initialized || !isAuthenticated || allowed || pathname === '/access-denied') return;
    const from = pathname ? `?from=${encodeURIComponent(pathname)}` : '';
    router.replace(`/access-denied${from}`);
  }, [allowed, initialized, isAuthenticated, pathname, router]);

  useEffect(() => {
    if (!autoRedirectToLogin || !initialized || isAuthenticated) return;
    const next = pathname ? `?next=${encodeURIComponent(pathname)}` : '';
    router.replace(`/login${next}`);
  }, [autoRedirectToLogin, initialized, isAuthenticated, pathname, router]);

  if (!initialized) return <p className="muted">Restoring session...</p>;

  if (!isAuthenticated) {
    const next = pathname ? `?next=${encodeURIComponent(pathname)}` : '';
    return (
      <article className="card blocked access-block">
        <p className="eyebrow">Authentication required</p>
        <h3>Log in to continue</h3>
        <p className="muted">Your session is required before opening this workspace.</p>
        <Link className="button button-primary" href={`/login${next}`}>
          Log in
        </Link>
      </article>
    );
  }

  if (!allowed) {
    return (
      <article className="card blocked access-block">
        <p className="eyebrow">Access denied</p>
        <h3>{title}</h3>
        <p className="muted">{description}</p>
        <p className="workspace-access-meta">
          Signed in as <strong>{user?.email || user?.name || 'unknown user'}</strong>
        </p>
        <div className="inline-actions">
          <Link className="button button-primary" href="/access-denied">
            Open access page
          </Link>
          <button
            className="button"
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
          >
            Log out
          </button>
        </div>
      </article>
    );
  }

  return <>{children}</>;
}
