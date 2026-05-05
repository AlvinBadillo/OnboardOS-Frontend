'use client';

import Link from 'next/link';

import { useAuth } from '../providers/dev-user-context';

type DevUserHeaderProps = {
  profileHref: string;
};

export default function DevUserHeader({ profileHref }: DevUserHeaderProps) {
  const { user } = useAuth();

  if (!user) return null;

  return (
    <div className="dev-user-shell">
      <div className="dev-user-heading">
        <p className="dev-user-caption">Signed in</p>
        <p className="dev-user-inline-note">{user?.email || 'Session active'}</p>
      </div>
      <Link className="profile-entry" href={profileHref}>
        <span className="profile-entry-avatar" aria-hidden="true">
          {(user?.name || user?.email || 'U').trim().charAt(0).toUpperCase()}
        </span>
        <span className="profile-entry-copy">
          <strong>{user?.name || 'Open profile'}</strong>
          <span>Profile and session</span>
        </span>
      </Link>
    </div>
  );
}
