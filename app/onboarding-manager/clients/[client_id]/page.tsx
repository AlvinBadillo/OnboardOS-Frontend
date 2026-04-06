'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../../components/admin/admin-primitives';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import CopyIdButton from '../../../../components/ui/copy-id-button';
import { EmptyState, LoadingState } from '../../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../../lib/api';
import { formatDate } from '../../../../lib/format';
import {
  ApiError,
  AssignStepOwnerPayload,
  Client,
  CreateOnboardingInstancePayload,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  OnboardingTemplate,
  StepInstance,
  User,
} from '../../../../types';

type OwnerInputState = Record<string, { owner_user_id: string; reason: string }>;

function encodeLookup(value: string): string {
  return encodeURIComponent(value.trim());
}

function normalizeStatus(value?: string | null) {
  return (value || 'unknown').toLowerCase();
}

function optionalString(value?: string): string | undefined {
  const normalized = value?.trim() || '';
  return normalized || undefined;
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

function sortInstancesByStartDate(instances: OnboardingInstance[]) {
  return instances.slice().sort((left, right) => {
    const leftStamp = left.start_date ? Date.parse(left.start_date) : 0;
    const rightStamp = right.start_date ? Date.parse(right.start_date) : 0;
    return rightStamp - leftStamp;
  });
}

export default function OnboardingManagerClientDetailPage() {
  const { client_id } = useParams<{ client_id: string }>();
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [client, setClient] = useState<Client | null>(null);
  const [clientInstances, setClientInstances] = useState<OnboardingInstance[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [templates, setTemplates] = useState<OnboardingTemplate[]>([]);
  const [selectedTemplateID, setSelectedTemplateID] = useState('');
  const [launching, setLaunching] = useState(false);
  const [selectedInstanceId, setSelectedInstanceId] = useState('');
  const [instanceDetail, setInstanceDetail] = useState<OnboardingInstanceDetailResponse | null>(null);
  const [ownerInputs, setOwnerInputs] = useState<OwnerInputState>({});

  const usersByID = useMemo(() => {
    const map = new Map<string, User>();
    for (const user of users) map.set(user.user_id, user);
    return map;
  }, [users]);

  const orderedInstances = useMemo(
    () => sortInstancesByStartDate(clientInstances),
    [clientInstances],
  );
  const activeInstancesCount = useMemo(
    () =>
      orderedInstances.filter((instance) =>
        ['not_started', 'in_progress', 'blocked'].includes(normalizeStatus(instance.status)),
      ).length,
    [orderedInstances],
  );

  const selectedInstance = instanceDetail?.onboarding_instance;
  const publishedTemplates = useMemo(
    () => templates.filter((item) => (item.status || 'draft').toLowerCase() === 'published'),
    [templates],
  );

  const orderedPhases = useMemo(
    () =>
      selectedInstance?.phases
        .slice()
        .sort((a, b) => a.phase_order - b.phase_order) || [],
    [selectedInstance],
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

  async function loadPipeline(instanceLookup: string, options?: { silent?: boolean }) {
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

    try {
      const row = await apiRequest<Client>({ path: `/clients/${client_id}`, userId });

      const [instancesRes, usersRes, templatesRes] = await Promise.allSettled([
        apiRequest<OnboardingInstance[]>({
          path: '/onboarding-instances',
          userId,
          query: { limit: 200, offset: 0 },
        }),
        apiRequest<User[]>({
          path: '/users',
          userId,
          query: { limit: 200, offset: 0 },
        }),
        apiRequest<OnboardingTemplate[]>({
          path: '/onboarding-templates',
          userId,
          query: { limit: 200, offset: 0 },
        }),
      ]);

      if (instancesRes.status === 'rejected') {
        const msg = normalizeErrorMessage(instancesRes.reason);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
      if (usersRes.status === 'rejected') {
        const msg = normalizeErrorMessage(usersRes.reason);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
      if (templatesRes.status === 'rejected') {
        const msg = normalizeErrorMessage(templatesRes.reason);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }

      const nextInstances =
        (instancesRes.status === 'fulfilled' ? instancesRes.value : []).filter(
          (instance) =>
            instance.client_id === client_id
            || (instance.client_name || '').toLowerCase() === row.name.toLowerCase(),
        );
      const nextUsers = usersRes.status === 'fulfilled' ? usersRes.value : [];
      const nextTemplates = templatesRes.status === 'fulfilled' ? templatesRes.value : [];

      setClient(row);
      setClientInstances(nextInstances);
      setUsers(nextUsers);
      setTemplates(nextTemplates);
      setSelectedTemplateID((current) => {
        if (current && nextTemplates.some((item) => item.template_id === current)) return current;
        const firstPublished = nextTemplates.find((item) => (item.status || 'draft').toLowerCase() === 'published');
        return firstPublished?.template_id || '';
      });

      const availableIDs = new Set(nextInstances.map((instance) => instance.instance_id));
      const preferred = availableIDs.has(selectedInstanceId)
        ? selectedInstanceId
        : sortInstancesByStartDate(nextInstances)[0]?.instance_id || '';

      if (preferred) {
        await loadPipeline(preferred, { silent: true });
      } else {
        setSelectedInstanceId('');
        setInstanceDetail(null);
      }
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
      setClient(null);
      setClientInstances([]);
      setInstanceDetail(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [userId, client_id]);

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
      if (selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
    }
  }

  async function startOnboarding() {
    const template = templates.find((item) => item.template_id === selectedTemplateID);
    if (!template) {
      notify({ kind: 'info', title: 'Template required', description: 'Select a published template before starting onboarding.' });
      return;
    }

    setLaunching(true);
    try {
      const payloadByName: CreateOnboardingInstancePayload = {
        client_id,
        template_id: template.template_id,
        template_name: template.name,
      };
      const payloadByID: CreateOnboardingInstancePayload = {
        client_id,
        template_id: template.template_id,
      };

      let created: OnboardingInstance;
      try {
        created = await apiRequest<OnboardingInstance>({
          path: '/onboarding-instances',
          method: 'POST',
          userId,
          body: payloadByName,
        });
      } catch (error) {
        if (!(error instanceof ApiError) || ![400, 404].includes(error.status)) throw error;
        created = await apiRequest<OnboardingInstance>({
          path: '/onboarding-instances',
          method: 'POST',
          userId,
          body: payloadByID,
        });
      }

      notify({ kind: 'success', title: 'Onboarding started', description: `Pipeline ${onboardingLookupValue(created)} created.` });
      await load();
      await loadPipeline(created.instance_id, { silent: true });
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setLaunching(false);
    }
  }

  if (loading) return <LoadingState label="Loading client workspace..." />;

  if (!client) return <EmptyState label="Client not found." />;

  return (
    <section className="stack">
      <AdminPageIntro
        label="Role Workspace"
        title={(
          <>
            Onboarding Manager
            <span className="hero-separator">/</span>
            {client.name}
          </>
        )}
        description={`Client status: ${client.status}`}
        pulse
        actions={(
          <div className="inline-actions">
            <Link href="/onboarding-manager" className="button button-ghost">Back to Manager Queue</Link>
            <Link href={`/admin/clients/${client.client_id}`} className="button button-ghost">Open Admin Detail</Link>
            <button className="button button-secondary" type="button" onClick={load}>Refresh</button>
          </div>
        )}
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>client id</span>
              <strong>{client.client_id.slice(0, 8)}</strong>
              <span>copy full ID from control panel</span>
            </div>
            <div className="workspace-metric-chip">
              <span>onboarding instances</span>
              <strong>{orderedInstances.length}</strong>
              <span>{activeInstancesCount} currently active</span>
            </div>
            <div className="workspace-metric-chip">
              <span>assignable users</span>
              <strong>{users.filter((item) => item.is_active).length}</strong>
              <span>active users loaded</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div>
            <h3>Client Onboarding Pipelines</h3>
            <p className="workspace-section-copy">Select an instance to review updated status and assign task ownership.</p>
          </div>
          <div className="inline-actions">
            <label className="field" style={{ minWidth: 320 }}>
              <span>Published template</span>
              <select value={selectedTemplateID} onChange={(event) => setSelectedTemplateID(event.target.value)}>
                <option value="">Select a template</option>
                {publishedTemplates.map((template) => (
                  <option key={template.template_id} value={template.template_id}>
                    {template.name} v{template.version}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button button-primary"
              type="button"
              onClick={startOnboarding}
              disabled={!selectedTemplateID || launching}
            >
              {launching ? 'Starting...' : 'Start Onboarding'}
            </button>
            <CopyIdButton value={client.client_id} />
          </div>
        </div>

        {orderedInstances.length === 0 ? <EmptyState label="No onboarding instances found for this client yet." /> : null}

        {orderedInstances.map((instance) => (
          <div key={instance.instance_id} className="list-row">
            <div>
              <div className="inline-actions">
                <p className="row-title">{instanceDisplayName(instance)}</p>
                <AdminStatusPill value={instance.status} />
              </div>
              <p className="muted">
                {instance.template_name || instance.template_id}
                {instance.start_date ? ` · started ${formatDate(instance.start_date)}` : ''}
              </p>
            </div>
            <div className="inline-actions">
              <CopyIdButton value={instance.instance_id} />
              <button
                className="button button-secondary"
                type="button"
                onClick={() => loadPipeline(onboardingLookupValue(instance))}
              >
                View Updated Pipeline Status
              </button>
            </div>
          </div>
        ))}
      </article>

      <article className="card workspace-section">
        <div className="inline-actions spread">
          <div>
            <h3>Task Ownership</h3>
            <p className="workspace-section-copy">Assign owners for tasks in the selected onboarding instance.</p>
          </div>
          <label className="field" style={{ minWidth: 320 }}>
            <span>Selected onboarding instance</span>
            <select
              value={selectedInstanceId}
              onChange={(event) => {
                const next = event.target.value;
                setSelectedInstanceId(next);
                if (!next) {
                  setInstanceDetail(null);
                  return;
                }
                void loadPipeline(next);
              }}
            >
              <option value="">Select an instance</option>
              {orderedInstances.map((instance) => (
                <option key={instance.instance_id} value={instance.instance_id}>
                  {instanceDisplayName(instance)} · {instance.status}
                </option>
              ))}
            </select>
          </label>
        </div>

        {pipelineLoading ? <LoadingState label="Loading onboarding pipeline..." /> : null}
        {!pipelineLoading && !selectedInstance ? (
          <EmptyState label="Select an onboarding instance to manage assignments." />
        ) : null}

        {!pipelineLoading && selectedInstance ? (
          <div className="stack-sm">
            <div className="panel subtle stack-sm">
              <div className="inline-actions spread">
                <div>
                  <p className="row-title">{instanceDisplayName(selectedInstance)}</p>
                  <p className="muted">
                    progress: {instanceDetail?.progress.completed_tasks || 0}/{instanceDetail?.progress.total_tasks || 0} tasks complete
                  </p>
                </div>
                <div className="inline-actions">
                  <AdminStatusPill value={selectedInstance.status} />
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => loadPipeline(selectedInstance.instance_id)}
                  >
                    View Updated Pipeline Status
                  </button>
                </div>
              </div>
            </div>

            {flattenedSteps.length === 0 ? <EmptyState label="No tasks found in this onboarding instance." /> : null}

            {flattenedSteps.map(({ phaseName, phaseStatus, step }) => {
              const ownerInput = getOwnerInput(step);
              const currentOwner = step.owner_user_id ? usersByID.get(step.owner_user_id) : null;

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
