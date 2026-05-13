'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../components/admin/admin-primitives';
import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import Pagination from '../../../components/ui/pagination';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { Client, OnboardingInstance } from '../../../types';

const DIRECTORY_PAGE_SIZE = 10;
const FETCH_LIMIT = 200;

type ClientFilter = 'all' | 'unassigned_work' | 'assigned_work';

type ClientOnboardingRow = {
  client: Client;
  latestInstance: OnboardingInstance | null;
  activeCount: number;
  totalInstances: number;
  unassignedSteps: number;
  totalSteps: number;
};

function instanceDisplayName(instance?: Partial<OnboardingInstance> | null): string {
  if (!instance) return 'Onboarding Instance';
  return (
    (instance.name || instance.instance_name || instance.template_name || '').trim()
    || 'Onboarding Instance'
  );
}

function normalizeStatus(value?: string | null) {
  return (value || 'unknown').toLowerCase();
}

function isActiveWorkStatus(value?: string | null) {
  const status = normalizeStatus(value);
  return status === 'active' || status === 'in_progress';
}

function sortInstancesByStartDate(instances: OnboardingInstance[]) {
  return instances.slice().sort((left, right) => {
    const leftStamp = left.start_date ? Date.parse(left.start_date) : 0;
    const rightStamp = right.start_date ? Date.parse(right.start_date) : 0;
    return rightStamp - leftStamp;
  });
}

export default function OnboardingManagerClientsPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [clients, setClients] = useState<Client[]>([]);
  const [instances, setInstances] = useState<OnboardingInstance[]>([]);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [clientFilter, setClientFilter] = useState<ClientFilter>('all');

  const clientRows = useMemo<ClientOnboardingRow[]>(() => {
    const byClient = new Map<string, OnboardingInstance[]>();

    for (const instance of instances) {
      const current = byClient.get(instance.client_id) || [];
      current.push(instance);
      byClient.set(instance.client_id, current);
    }

    return clients.map((client) => {
      const allForClient = sortInstancesByStartDate(byClient.get(client.client_id) || []);
      const latestInstance = allForClient[0] || null;
      const activeCount = allForClient.filter((item) => isActiveWorkStatus(item.status)).length;
      const latestSteps = (latestInstance?.phases || []).flatMap((phase) => phase.steps || []);
      const unassignedSteps = latestSteps.filter((step) => !step.owner_user_id).length;

      return {
        client,
        latestInstance,
        activeCount,
        totalInstances: allForClient.length,
        unassignedSteps,
        totalSteps: latestSteps.length,
      };
    });
  }, [clients, instances]);

  const filteredClientRows = useMemo(() => {
    const lookup = search.trim().toLowerCase();
    const byAssignment = clientRows.filter((row) => {
      if (clientFilter === 'unassigned_work') return row.unassignedSteps > 0;
      if (clientFilter === 'assigned_work') return row.totalSteps > 0 && row.unassignedSteps === 0;
      return true;
    });

    if (!lookup) return byAssignment;

    return byAssignment.filter(({ client, latestInstance }) => {
      const currentStatus = normalizeStatus(latestInstance?.status || 'not_started');
      return (
        client.name.toLowerCase().includes(lookup)
        || currentStatus.includes(lookup)
      );
    });
  }, [clientRows, clientFilter, search]);

  const visibleClientRows = useMemo(
    () => filteredClientRows.slice(offset, offset + DIRECTORY_PAGE_SIZE),
    [filteredClientRows, offset],
  );
  const hasNextPage = useMemo(
    () => offset + DIRECTORY_PAGE_SIZE < filteredClientRows.length,
    [offset, filteredClientRows.length],
  );
  const activeOnboardingCount = useMemo(
    () => clientRows.filter((row) => isActiveWorkStatus(row.latestInstance?.status || '')).length,
    [clientRows],
  );

  useEffect(() => {
    setOffset(0);
  }, [search, clientFilter]);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [clientsRes, instancesRes] = await Promise.allSettled([
          apiRequest<Client[]>({
            path: '/clients',
            userId,
            query: { limit: FETCH_LIMIT, offset: 0 },
          }),
          apiRequest<OnboardingInstance[]>({
            path: '/onboarding-instances',
            userId,
            query: { limit: FETCH_LIMIT, offset: 0 },
          }),
        ]);

        if (clientsRes.status === 'rejected') {
          const msg = normalizeErrorMessage(clientsRes.reason);
          notify({ kind: 'error', title: msg.title, description: msg.description });
        }
        if (instancesRes.status === 'rejected') {
          const msg = normalizeErrorMessage(instancesRes.reason);
          notify({ kind: 'error', title: msg.title, description: msg.description });
        }

        setClients(clientsRes.status === 'fulfilled' ? clientsRes.value : []);
        setInstances(instancesRes.status === 'fulfilled' ? instancesRes.value : []);
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [notify, userId]);

  if (loading) return <LoadingState label="Loading client directory..." />;

  return (
    <section className="stack">
      <AdminPageIntro
        label="Role Workspace"
        title="Medido Onboarding Manager"
        description="Review accessible client onboarding status, open client records, and jump straight into the latest pipeline."
        pulse
        actions={(
          <Link href="/onboarding-manager" className="button button-secondary">
            Open Queue
          </Link>
        )}
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>accessible clients</span>
              <strong>{clients.length}</strong>
              <span>assigned to this manager or currently unassigned</span>
            </div>
            <div className="workspace-metric-chip">
              <span>onboarding instances</span>
              <strong>{instances.length}</strong>
              <span>live and historical snapshots</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div>
            <h3>Client Onboarding Statuses</h3>
            <p className="workspace-section-copy">Visible client status directory with quick access to the latest onboarding instance.</p>
          </div>
          <div className="inline-actions" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <label className="field">
              <span>Assignment filter</span>
              <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value as ClientFilter)}>
                <option value="all">Accessible clients</option>
                <option value="unassigned_work">Unassigned task work</option>
                <option value="assigned_work">Fully assigned tasks</option>
              </select>
            </label>
            <input
              className="search-input"
              placeholder="Search client name or onboarding status"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>

        {visibleClientRows.length === 0 ? <EmptyState label="No clients found for the current filter." /> : null}

        {visibleClientRows.map(({ client, latestInstance, activeCount, totalInstances, unassignedSteps, totalSteps }) => (
          <div key={client.client_id} className="list-row">
            <Link href={`/onboarding-manager/clients/${client.client_id}`} className="manager-client-row-link">
              <div className="inline-actions">
                <p className="row-title">{client.name}</p>
                <AdminStatusPill value={latestInstance?.status || 'not_started'} />
                <AdminStatusPill value={unassignedSteps > 0 ? 'unassigned work' : 'assigned work'} />
              </div>
              <p className="muted">
                client status: {client.status} · instances: {totalInstances} · active/in progress: {activeCount}
                {totalSteps > 0 ? ` · unassigned tasks: ${unassignedSteps}/${totalSteps}` : ''}
                {latestInstance?.start_date ? ` · started ${formatDate(latestInstance.start_date)}` : ''}
              </p>
            </Link>
            <div className="inline-actions">
              {latestInstance ? (
                <Link
                  href={`/onboarding-manager/clients/${client.client_id}?instance=${latestInstance.instance_id}&view=pipeline`}
                  className="button button-secondary"
                >
                  View Latest Pipeline
                </Link>
              ) : (
                <span className="muted">No onboarding instance yet</span>
              )}
              <Link href={`/onboarding-manager/clients/${client.client_id}`} className="button button-ghost">
                Client Detail
              </Link>
            </div>
          </div>
        ))}

        <Pagination offset={offset} limit={DIRECTORY_PAGE_SIZE} hasNextPage={hasNextPage} onChangeOffset={setOffset} />
      </article>
    </section>
  );
}
