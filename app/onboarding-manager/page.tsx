'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../components/admin/admin-primitives';
import { useDevUser } from '../../components/providers/dev-user-context';
import { useToast } from '../../components/providers/toast-context';
import CopyIdButton from '../../components/ui/copy-id-button';
import Pagination from '../../components/ui/pagination';
import { EmptyState, LoadingState } from '../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import {
  AssignStepOwnerPayload,
  Client,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  StepInstance,
  User,
} from '../../types';

const DIRECTORY_PAGE_SIZE = 10;
const FETCH_LIMIT = 200;

type OwnerInputState = Record<string, { owner_user_id: string; reason: string }>;

type ClientOnboardingRow = {
  client: Client;
  latestInstance: OnboardingInstance | null;
  activeCount: number;
  totalInstances: number;
};

function encodeLookup(value: string): string {
  return encodeURIComponent(value.trim());
}

function onboardingLookupValue(instance: OnboardingInstance): string {
  return (instance.instance_id || instance.instance_name || instance.name || '').trim();
}

function instanceDisplayName(instance?: Partial<OnboardingInstance> | null): string {
  if (!instance) return 'Onboarding Instance';
  return (
    (instance.name || instance.instance_name || '').trim()
    || `Instance ${instance.instance_id?.slice(0, 8) || ''}`.trim()
  );
}

function normalizeStatus(value?: string | null) {
  return (value || 'unknown').toLowerCase();
}

function optionalString(value?: string): string | undefined {
  const normalized = value?.trim() || '';
  return normalized || undefined;
}

function sortInstancesByStartDate(instances: OnboardingInstance[]) {
  return instances.slice().sort((left, right) => {
    const leftStamp = left.start_date ? Date.parse(left.start_date) : 0;
    const rightStamp = right.start_date ? Date.parse(right.start_date) : 0;
    return rightStamp - leftStamp;
  });
}

export default function OnboardingManagerPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [instances, setInstances] = useState<OnboardingInstance[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [selectedInstanceId, setSelectedInstanceId] = useState('');
  const [instanceDetail, setInstanceDetail] = useState<OnboardingInstanceDetailResponse | null>(null);
  const [ownerInputs, setOwnerInputs] = useState<OwnerInputState>({});

  const usersById = useMemo(() => {
    const map = new Map<string, User>();
    for (const user of users) map.set(user.user_id, user);
    return map;
  }, [users]);

  const instanceLookupOptions = useMemo(
    () => sortInstancesByStartDate(instances),
    [instances],
  );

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
      const activeCount = allForClient.filter((item) => ['not_started', 'in_progress', 'blocked'].includes(normalizeStatus(item.status))).length;

      return {
        client,
        latestInstance,
        activeCount,
        totalInstances: allForClient.length,
      };
    });
  }, [clients, instances]);

  const filteredClientRows = useMemo(() => {
    const lookup = search.trim().toLowerCase();
    if (!lookup) return clientRows;

    return clientRows.filter(({ client, latestInstance }) => {
      const currentStatus = normalizeStatus(latestInstance?.status || 'not_started');
      return (
        client.name.toLowerCase().includes(lookup)
        || client.client_id.toLowerCase().includes(lookup)
        || currentStatus.includes(lookup)
      );
    });
  }, [clientRows, search]);

  const visibleClientRows = useMemo(
    () => filteredClientRows.slice(offset, offset + DIRECTORY_PAGE_SIZE),
    [filteredClientRows, offset],
  );
  const hasNextPage = useMemo(
    () => offset + DIRECTORY_PAGE_SIZE < filteredClientRows.length,
    [offset, filteredClientRows.length],
  );

  const selectedInstanceDetail = instanceDetail?.onboarding_instance;

  const orderedPhases = useMemo(
    () =>
      selectedInstanceDetail?.phases
        .slice()
        .sort((a, b) => a.phase_order - b.phase_order) || [],
    [selectedInstanceDetail],
  );

  const flattenedSteps = useMemo(
    () =>
      orderedPhases.flatMap((phase) =>
        phase.steps
          .slice()
          .sort((a, b) => a.step_order - b.step_order)
          .map((step) => ({ phaseName: phase.name, phaseStatus: phase.status, step })),
      ),
    [orderedPhases],
  );

  const unassignedCount = useMemo(
    () => flattenedSteps.filter(({ step }) => !step.owner_user_id).length,
    [flattenedSteps],
  );

  const activeOnboardingCount = useMemo(
    () => clientRows.filter((row) => ['not_started', 'in_progress', 'blocked'].includes(normalizeStatus(row.latestInstance?.status || ''))).length,
    [clientRows],
  );

  async function loadInstanceDetail(instanceLookup: string, options?: { silent?: boolean }) {
    const lookup = instanceLookup.trim();
    if (!lookup) {
      setInstanceDetail(null);
      return;
    }

    setPipelineLoading(true);
    try {
      const detail = await apiRequest<OnboardingInstanceDetailResponse>({
        path: `/onboarding-instances/${encodeLookup(lookup)}`,
        userId,
      });
      setInstanceDetail(detail);
      setSelectedInstanceId(detail.onboarding_instance.instance_id);
    } catch (error) {
      if (!options?.silent) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
      setInstanceDetail(null);
    } finally {
      setPipelineLoading(false);
    }
  }

  async function load() {
    setLoading(true);

    const [clientsRes, instancesRes, usersRes] = await Promise.allSettled([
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
      apiRequest<User[]>({
        path: '/users',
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
    if (usersRes.status === 'rejected') {
      const msg = normalizeErrorMessage(usersRes.reason);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }

    const nextClients = clientsRes.status === 'fulfilled' ? clientsRes.value : [];
    const nextInstances = instancesRes.status === 'fulfilled' ? instancesRes.value : [];
    const nextUsers = usersRes.status === 'fulfilled' ? usersRes.value : [];

    setClients(nextClients);
    setInstances(nextInstances);
    setUsers(nextUsers);

    const availableInstanceIDs = new Set(nextInstances.map((item) => item.instance_id));
    const preferredInstanceID = availableInstanceIDs.has(selectedInstanceId)
      ? selectedInstanceId
      : sortInstancesByStartDate(nextInstances)[0]?.instance_id || '';

    if (preferredInstanceID) {
      await loadInstanceDetail(preferredInstanceID, { silent: true });
    } else {
      setSelectedInstanceId('');
      setInstanceDetail(null);
    }

    setLoading(false);
  }

  useEffect(() => {
    load();
  }, [userId]);

  useEffect(() => {
    setOffset(0);
  }, [search]);

  function getOwnerInput(step: StepInstance) {
    return ownerInputs[step.step_instance_id] || {
      owner_user_id: step.owner_user_id || '',
      reason: '',
    };
  }

  async function assignStepOwner(step: StepInstance) {
    const input = getOwnerInput(step);
    const ownerUserID = input.owner_user_id.trim();

    if (!ownerUserID) {
      notify({ kind: 'info', title: 'Owner required', description: 'Select a user or enter a user ID before assigning.' });
      return;
    }

    const payload: AssignStepOwnerPayload = {
      owner_user_id: ownerUserID,
      reason: optionalString(input.reason),
    };

    setPipelineLoading(true);
    try {
      await apiRequest<StepInstance>({
        path: `/step-instances/${step.step_instance_id}/owner`,
        method: 'PATCH',
        userId,
        body: payload,
      });

      notify({ kind: 'success', title: 'Task owner assigned' });

      setOwnerInputs((prev) => ({
        ...prev,
        [step.step_instance_id]: {
          owner_user_id: ownerUserID,
          reason: '',
        },
      }));

      if (selectedInstanceId) await loadInstanceDetail(selectedInstanceId, { silent: true });
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
    }
  }

  if (loading) return <LoadingState label="Loading onboarding manager workspace..." />;

  return (
    <section className="stack">
      <AdminPageIntro
        label="Role Workspace"
        title="Onboarding Manager"
        description="Monitor every client onboarding status and reassign live task ownership from one queue."
        pulse
        actions={(
          <button className="button button-secondary" type="button" onClick={load}>
            Refresh
          </button>
        )}
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>clients tracked</span>
              <strong>{clients.length}</strong>
              <span>{activeOnboardingCount} with active onboarding work</span>
            </div>
            <div className="workspace-metric-chip">
              <span>onboarding instances</span>
              <strong>{instances.length}</strong>
              <span>{instanceLookupOptions.length === 0 ? 'no pipelines available' : 'live and historical snapshots'}</span>
            </div>
            <div className="workspace-metric-chip">
              <span>assignable users</span>
              <strong>{users.length}</strong>
              <span>visible in this workspace session</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div>
            <h3>Client Onboarding Statuses</h3>
            <p className="workspace-section-copy">Cross-client status directory with quick access to the latest onboarding instance.</p>
          </div>
          <input
            className="search-input"
            placeholder="Search client name, ID, or onboarding status"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {visibleClientRows.length === 0 ? <EmptyState label="No clients found for the current filter." /> : null}

        {visibleClientRows.map(({ client, latestInstance, activeCount, totalInstances }) => (
          <div key={client.client_id} className="list-row">
            <div>
              <div className="inline-actions">
                <p className="row-title">{client.name}</p>
                <AdminStatusPill value={latestInstance?.status || 'not_started'} />
              </div>
              <p className="muted">
                client status: {client.status} · instances: {totalInstances} · active: {activeCount}
                {latestInstance?.start_date ? ` · started ${formatDate(latestInstance.start_date)}` : ''}
              </p>
            </div>
            <div className="inline-actions">
              <CopyIdButton value={client.client_id} />
              {latestInstance ? (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => loadInstanceDetail(onboardingLookupValue(latestInstance))}
                >
                  View Latest Pipeline
                </button>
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

      <article className="card workspace-section">
        <div className="inline-actions spread">
          <div>
            <h3>Task Ownership Control</h3>
            <p className="workspace-section-copy">Pick an onboarding instance and assign owners to its tasks.</p>
          </div>
          <label className="field" style={{ minWidth: 320 }}>
            <span>Onboarding instance</span>
            <select
              value={selectedInstanceId}
              onChange={(event) => {
                const next = event.target.value;
                setSelectedInstanceId(next);
                if (!next) {
                  setInstanceDetail(null);
                  return;
                }
                void loadInstanceDetail(next);
              }}
            >
              <option value="">Select an instance</option>
              {instanceLookupOptions.map((item) => (
                <option key={item.instance_id} value={item.instance_id}>
                  {instanceDisplayName(item)} · {item.client_name || item.client_id} · {item.status}
                </option>
              ))}
            </select>
          </label>
        </div>

        {pipelineLoading ? <LoadingState label="Loading selected onboarding pipeline..." /> : null}

        {!pipelineLoading && !selectedInstanceDetail ? (
          <EmptyState label="Select an onboarding instance to manage task assignments." />
        ) : null}

        {!pipelineLoading && selectedInstanceDetail ? (
          <div className="stack-sm">
            <div className="panel subtle stack-sm">
              <div className="inline-actions spread">
                <div>
                  <p className="row-title">{instanceDisplayName(selectedInstanceDetail)}</p>
                  <p className="muted">
                    client: {selectedInstanceDetail.client_name || selectedInstanceDetail.client_id} · template: {selectedInstanceDetail.template_name || selectedInstanceDetail.template_id}
                  </p>
                </div>
                <div className="inline-actions">
                  <AdminStatusPill value={selectedInstanceDetail.status} />
                  <CopyIdButton value={selectedInstanceDetail.instance_id} />
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => loadInstanceDetail(selectedInstanceDetail.instance_id)}
                    disabled={pipelineLoading}
                  >
                    {pipelineLoading ? 'Refreshing...' : 'View Updated Pipeline Status'}
                  </button>
                </div>
              </div>
              <p className="muted">
                Progress: {instanceDetail?.progress.completed_tasks || 0}/{instanceDetail?.progress.total_tasks || 0} tasks complete · unassigned tasks: {unassignedCount}
              </p>
            </div>

            {flattenedSteps.length === 0 ? <EmptyState label="No tasks found in this onboarding instance." /> : null}

            {flattenedSteps.map(({ phaseName, phaseStatus, step }) => {
              const ownerInput = getOwnerInput(step);
              const currentOwner = step.owner_user_id ? usersById.get(step.owner_user_id) : null;

              return (
                <div key={step.step_instance_id} className="list-row">
                  <div>
                    <div className="inline-actions">
                      <p className="row-title">{phaseName} · {step.step_order}. {step.name}</p>
                      <AdminStatusPill value={step.status} />
                    </div>
                    <p className="muted">
                      phase: {phaseStatus} · responsibility: {step.responsibility} · owner: {currentOwner ? `${currentOwner.name} (${currentOwner.user_id})` : (step.owner_user_id || 'unassigned')}
                    </p>
                  </div>
                  <div className="inline-actions" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <CopyIdButton value={step.step_instance_id} />
                    <select
                      value={ownerInput.owner_user_id}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        setOwnerInputs((prev) => ({
                          ...prev,
                          [step.step_instance_id]: {
                            ...ownerInput,
                            owner_user_id: nextValue,
                          },
                        }));
                      }}
                    >
                      <option value="">Select owner</option>
                      {users
                        .filter((user) => user.is_active)
                        .map((user) => (
                          <option key={user.user_id} value={user.user_id}>
                            {user.name} · {user.email}
                          </option>
                        ))}
                    </select>
                    <input
                      className="search-input"
                      style={{ minWidth: 210 }}
                      placeholder="owner_user_id"
                      value={ownerInput.owner_user_id}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        setOwnerInputs((prev) => ({
                          ...prev,
                          [step.step_instance_id]: {
                            ...ownerInput,
                            owner_user_id: nextValue,
                          },
                        }));
                      }}
                    />
                    <input
                      className="search-input"
                      style={{ minWidth: 200 }}
                      placeholder="reason (optional)"
                      value={ownerInput.reason}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        setOwnerInputs((prev) => ({
                          ...prev,
                          [step.step_instance_id]: {
                            ...ownerInput,
                            reason: nextValue,
                          },
                        }));
                      }}
                    />
                    <button className="button button-secondary" type="button" onClick={() => assignStepOwner(step)}>
                      Assign Owner
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </article>
    </section>
  );
}
