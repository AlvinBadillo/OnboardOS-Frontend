'use client';

import { ReactNode } from 'react';

import { useDevUser } from '../providers/dev-user-context';

type ProtectedGateProps = {
  children: ReactNode;
};

export default function ProtectedGate({ children }: ProtectedGateProps) {
  const { initialized, userId } = useDevUser();

  if (!initialized) return <p className="muted">Loading user context...</p>;

  if (!userId) {
    return (
      <article className="card blocked">
        <h3>Set a user ID to continue</h3>
        <p className="muted">This workspace uses the `X-User-Id` header. Add a valid UUID in the top-right field.</p>
      </article>
    );
  }

  return <>{children}</>;
}
