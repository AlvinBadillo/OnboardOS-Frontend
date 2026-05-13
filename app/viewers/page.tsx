'use client';

import { useDevUser } from '../../components/providers/dev-user-context';
import { ClientDashboard } from '../../components/client/client-dashboard';
import { EmptyState, LoadingState } from '../../components/ui/page-states';

export default function ViewersPage() {
  const { initialized, loading, user } = useDevUser();
  const clientId = (user?.client_id || '').trim();

  if (!initialized || loading) return <LoadingState label="Loading client member workspace..." />;

  if (!clientId) {
    return (
      <article className="card workspace-section">
        <EmptyState label="No client workspace is linked to this Client Member account." />
      </article>
    );
  }

  return <ClientDashboard clientId={clientId} />;
}
