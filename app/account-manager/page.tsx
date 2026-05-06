'use client';

import { useEffect, useState } from 'react';

import { useDevUser } from '../../components/providers/dev-user-context';
import { EmptyState, LoadingState } from '../../components/ui/page-states';
import { ClientDashboard } from '../../components/client/client-dashboard';
import { apiRequest, normalizeErrorMessage } from '../../lib/api';
import { User } from '../../types';

type UserWithClientRelation = User & {
  client?: { client_id?: string | null } | null;
  clients?: Array<{ client_id?: string | null }>;
};

function extractClientID(user?: UserWithClientRelation | null): string {
  if (!user) return '';
  return (
    user.client_id
    || user.client?.client_id
    || user.clients?.[0]?.client_id
    || ''
  ).trim();
}

export default function AccountManagerPage() {
  const { user: authUser, userId } = useDevUser();
  const [loading, setLoading] = useState(true);
  const [clientId, setClientId] = useState('');
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    async function resolveClient() {
      if (!userId) {
        setClientId('');
        setLookupError('');
        setLoading(false);
        return;
      }

      setLoading(true);
      setLookupError('');

      try {
        const sessionClientId = extractClientID(authUser as UserWithClientRelation | null);
        if (sessionClientId) {
          setClientId(sessionClientId);
          return;
        }

        const user = await apiRequest<UserWithClientRelation>({
          path: `/users/${encodeURIComponent(userId)}`,
          userId,
        });
        const linkedClientId = extractClientID(user);
        if (linkedClientId) {
          setClientId(linkedClientId);
          return;
        }
        setClientId('');
        setLookupError('This Client Admin user is invalid because it is not linked to a client record.');
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        setClientId('');
        setLookupError(msg.description || msg.title);
      } finally {
        setLoading(false);
      }
    }

    resolveClient();
  }, [authUser, userId]);

  if (loading) return <LoadingState label="Loading client admin workspace..." />;

  if (!clientId) {
    return (
      <article className="card workspace-section">
        <EmptyState label={lookupError || 'No client workspace is available for this account.'} />
      </article>
    );
  }

  return <ClientDashboard clientId={clientId} canAssignClientMembers />;
}
