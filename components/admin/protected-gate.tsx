'use client';

import { ReactNode } from 'react';

import { useDevUser } from '../providers/dev-user-context';

type ProtectedGateProps = {
  children: ReactNode;
};

export default function ProtectedGate({ children }: ProtectedGateProps) {
  const { initialized, userId } = useDevUser();

  if (!initialized) return <p className="muted">Initializing user header...</p>;

  if (!userId) {
    return (
      <article className="card blocked">
        <h3>Set User ID to continue</h3>
        <p className="muted">Protected pages require `X-User-Id`. Use the Dev User Header input above.</p>
      </article>
    );
  }

  return <>{children}</>;
}
