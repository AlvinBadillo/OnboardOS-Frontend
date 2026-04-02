'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { AdminPageIntro } from '../../components/admin/admin-primitives';
import { useDevUser } from '../../components/providers/dev-user-context';
import { EmptyState, LoadingState } from '../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../lib/api';
import { OnboardingInstance, User } from '../../types';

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
  const [manualClientId, setManualClientId] = useState('');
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
          const match = rows.find((row) => row.user_id === userId) || rows[0];
          const fallbackClientID = extractClientID(match);
          if (fallbackClientID) {
            setResolvedClientId(fallbackClientID);
            return;
          }
        } catch (error) {
          directoryLookupError = error;
        }

        if (primaryLookupError || directoryLookupError) {
          // Role-safe fallback for client users: infer client_id from accessible onboarding instances.
          try {
            const instances = await apiRequest<OnboardingInstance[]>({
              path: '/onboarding-instances',
              userId,
              query: { limit: 10, offset: 0 },
            });
            const firstClientID = (instances[0]?.client_id || '').trim();
            if (firstClientID) {
              setResolvedClientId(firstClientID);
              return;
            }
          } catch {
            // Keep the original auth/lookup error below if this also fails.
          }

          const msg = normalizeErrorMessage(primaryLookupError || directoryLookupError);
          setLookupError(msg.description || msg.title);
          return;
        }

        setLookupError('This user is not linked to a client record yet.');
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
          <>
            <button
              className="button button-primary"
              type="button"
              disabled={!isReadyForOpen}
              onClick={() => router.push(`/client/${resolvedClientId}`)}
            >
              Open My Dashboard
            </button>
            <button
              className="button button-secondary"
              type="button"
              disabled={!manualClientId.trim()}
              onClick={() => router.push(`/client/${manualClientId.trim()}`)}
            >
              Open By Client ID
            </button>
          </>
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
              <Link href={`/client/${resolvedClientId}`} className="button button-secondary">
                Open In New Navigation
              </Link>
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
        <div className="panel subtle stack-sm">
          <p className="row-title">Manual fallback</p>
          <p className="muted">If relation lookup fails, paste a client_id and open directly.</p>
          <div className="inline-actions">
            <input
              className="search-input"
              style={{ minWidth: 300 }}
              placeholder="client_id"
              value={manualClientId}
              onChange={(event) => setManualClientId(event.target.value)}
            />
            <button
              className="button button-secondary"
              type="button"
              disabled={!manualClientId.trim()}
              onClick={() => router.push(`/client/${manualClientId.trim()}`)}
            >
              Open Client Route
            </button>
          </div>
        </div>
      </article>

      <article className="card workspace-section">
        <EmptyState label="Need direct access? Use /client/&lt;client_id&gt; for manual route entry." />
      </article>
    </section>
  );
}
