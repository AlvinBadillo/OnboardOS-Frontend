'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { AdminPageIntro } from '../../components/admin/admin-primitives';
import { useDevUser } from '../../components/providers/dev-user-context';
import { EmptyState, LoadingState } from '../../components/ui/page-states';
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

export default function ClientLandingPage() {
  const router = useRouter();
  const { userId } = useDevUser();

  const [loading, setLoading] = useState(false);
  const [resolvedClientId, setResolvedClientId] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [autoNavigatedClientId, setAutoNavigatedClientId] = useState('');

  const isReadyForOpen = useMemo(() => resolvedClientId.length > 0, [resolvedClientId]);

  useEffect(() => {
    if (!userId || loading || !resolvedClientId) return;
    if (autoNavigatedClientId === resolvedClientId) return;
    setAutoNavigatedClientId(resolvedClientId);
    router.push(`/client/${resolvedClientId}`);
  }, [userId, loading, resolvedClientId, autoNavigatedClientId, router]);

  useEffect(() => {
    async function resolveClientFromUser() {
      if (!userId) {
        setResolvedClientId('');
        setLookupError('');
        return;
      }

      setLoading(true);
      setLookupError('');
      setResolvedClientId('');

      try {
        let primaryLookupError: unknown;
        let directoryLookupError: unknown;
        try {
          // Primary lookup: direct user-by-id fetch.
          const user = await apiRequest<UserWithClientRelation>({
            path: `/users/${encodeURIComponent(userId)}`,
            userId,
          });
          const clientID = extractClientID(user);
          if (clientID) {
            setResolvedClientId(clientID);
            return;
          }
        } catch (error) {
          primaryLookupError = error;
        }

        // Fallback: search user directory and match exact user_id.
        try {
          const rows = await apiRequest<UserWithClientRelation[]>({
            path: '/users',
            userId,
            query: { search: userId, limit: 20, offset: 0 },
          });
          const match = rows.find((row) => row.user_id === userId);
          const directoryClientID = extractClientID(match);
          if (directoryClientID) {
            setResolvedClientId(directoryClientID);
            return;
          }
        } catch (error) {
          directoryLookupError = error;
        }

        if (primaryLookupError || directoryLookupError) {
          const msg = normalizeErrorMessage(primaryLookupError || directoryLookupError);
          setLookupError(msg.description || msg.title);
          return;
        }

        setLookupError('This client user is invalid because it is not linked to a client record.');
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        setLookupError(msg.description || msg.title);
      } finally {
        setLoading(false);
      }
    }

    resolveClientFromUser();
  }, [userId]);

  return (
    <section className="stack">
      <AdminPageIntro
        label="Client Workspace"
        title="Client Login"
        description="Use the Working User input above. We resolve the client relation from that user and open the client dashboard."
        actions={(
          <button
            className="button button-primary"
            type="button"
            disabled={!isReadyForOpen}
            onClick={() => router.push(`/client/${resolvedClientId}`)}
          >
            Open My Dashboard
          </button>
        )}
      />

      <article className="card workspace-section stack-sm">
        <h3>User To Client Mapping</h3>
        {!userId ? (
          <p className="muted">Add your client user UUID in the top-right Working User input.</p>
        ) : null}
        {loading ? <LoadingState label="Resolving client dashboard..." /> : null}
        {!loading && userId && resolvedClientId ? (
          <div className="panel subtle stack-sm">
            <p className="row-title">Client relation found</p>
            <p className="muted">Redirecting to your dashboard automatically.</p>
            <div className="inline-actions">
              <button className="button button-primary" type="button" onClick={() => router.push(`/client/${resolvedClientId}`)}>
                Continue To Dashboard
              </button>
            </div>
          </div>
        ) : null}
        {!loading && userId && !resolvedClientId ? (
          <article className="card blocked">
            <h3>Client dashboard unavailable</h3>
            <p className="muted">
              {lookupError || 'Could not resolve a client relationship for this user.'}
            </p>
          </article>
        ) : null}
      </article>

      <article className="card workspace-section">
        <EmptyState label="Client users must have a client_id assignment before the workspace can open." />
      </article>
    </section>
  );
}
