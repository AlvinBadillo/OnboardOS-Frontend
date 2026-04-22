'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../components/admin/admin-primitives';
import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import CopyIdButton from '../../../components/ui/copy-id-button';
import Modal from '../../../components/ui/modal';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import {
  Client,
  CreateStepBlockerPayload,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  PhaseInstance,
  StepBlocker,
  StepInstance,
  UpdateStepStatusResponse,
} from '../../../types';

type StatusInputState = Record<string, string>;
type BlockerFormState = Record<string, { title: string; description: string }>;
type BlockerViewFilter = 'active' | 'resolved' | 'all';

type PipelineLoadOptions = {
  silent?: boolean;
  suppressMissingLookupNotice?: boolean;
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

function summarizeInstancePhase(phase: PhaseInstance) {
  const totalSteps = phase.steps.length;
  const completedSteps = phase.steps.filter(
    (step) => step.status === 'completed' || step.status === 'skipped',
  ).length;
  const blockedSteps = phase.steps.filter((step) => step.status === 'blocked').length;
  const activeSteps = phase.steps.filter((step) => step.status === 'in_progress').length;

  return {
    totalSteps,
    completedSteps,
    blockedSteps,
    activeSteps,
  };
}

function formatBlockerAge(ageSeconds?: number) {
  if (typeof ageSeconds !== 'number' || Number.isNaN(ageSeconds) || ageSeconds < 0) return '-';
  if (ageSeconds < 60) return String(ageSeconds) + 's';
  if (ageSeconds < 3600) return String(Math.floor(ageSeconds / 60)) + 'm';
  if (ageSeconds < 86400) return String(Math.floor(ageSeconds / 3600)) + 'h';
  return String(Math.floor(ageSeconds / 86400)) + 'd';
}

function isActionableStepStatus(value: string) {
  return ['not_started', 'in_progress', 'completed'].includes(value);
}

export default function ClientDashboardPage() {
  const { client_id } = useParams<{ client_id: string }>();
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [client, setClient] = useState<Client | null>(null);
  const [clientInstances, setClientInstances] = useState<OnboardingInstance[]>([]);
  const [selectedInstanceId, setSelectedInstanceId] = useState('');
  const [onboardingDetail, setOnboardingDetail] = useState<OnboardingInstanceDetailResponse | null>(null);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [statusInputs, setStatusInputs] = useState<StatusInputState>({});
  const [blockerForms, setBlockerForms] = useState<BlockerFormState>({});
  const [selectedPhaseInstanceId, setSelectedPhaseInstanceId] = useState<string | null>(null);
  const [selectedStepForBlockersId, setSelectedStepForBlockersId] = useState<string | null>(null);
  const [blockerViewFilter, setBlockerViewFilter] = useState<BlockerViewFilter>('active');

  const orderedPipelinePhases = useMemo(
    () =>
      onboardingDetail?.onboarding_instance.phases
        .slice()
        .sort((a, b) => a.phase_order - b.phase_order) || [],
    [onboardingDetail],
  );

  const activePipelinePhaseCount = useMemo(
    () =>
      orderedPipelinePhases.filter((phase) => phase.status === 'in_progress' || phase.status === 'blocked').length,
    [orderedPipelinePhases],
  );

  const selectedPreviewPhase = useMemo(
    () => orderedPipelinePhases.find((phase) => phase.phase_instance_id === selectedPhaseInstanceId) || null,
    [orderedPipelinePhases, selectedPhaseInstanceId],
  );

  const selectedPreviewPhasePosition = useMemo(
    () =>
      selectedPreviewPhase
        ? orderedPipelinePhases.findIndex((phase) => phase.phase_instance_id === selectedPreviewPhase.phase_instance_id) + 1
        : 0,
    [orderedPipelinePhases, selectedPreviewPhase],
  );

  const selectedPreviewPhaseSummary = useMemo(
    () => (selectedPreviewPhase ? summarizeInstancePhase(selectedPreviewPhase) : null),
    [selectedPreviewPhase],
  );

  const selectedStepForBlockers = useMemo(() => {
    if (!selectedStepForBlockersId) return null;
    for (const phase of orderedPipelinePhases) {
      const step = phase.steps.find((item) => item.step_instance_id === selectedStepForBlockersId);
      if (step) return step;
    }
    return null;
  }, [orderedPipelinePhases, selectedStepForBlockersId]);

  const selectedStepBlockers = useMemo(
    () =>
      (selectedStepForBlockers?.blockers || [])
        .slice()
        .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || '')),
    [selectedStepForBlockers],
  );

  const selectedStepBlockerCounts = useMemo(() => {
    const counts = { all: selectedStepBlockers.length, active: 0, resolved: 0 };

    for (const blocker of selectedStepBlockers) {
      const normalizedStatus = (blocker.status || '').toLowerCase();
      if (normalizedStatus === 'resolved' || normalizedStatus === 'closed') counts.resolved += 1;
      else counts.active += 1;
    }

    return counts;
  }, [selectedStepBlockers]);

  const filteredStepBlockers = useMemo(() => {
    if (blockerViewFilter === 'all') return selectedStepBlockers;
    if (blockerViewFilter === 'resolved') {
      return selectedStepBlockers.filter((blocker) => ['resolved', 'closed'].includes((blocker.status || '').toLowerCase()));
    }
    return selectedStepBlockers.filter((blocker) => !['resolved', 'closed'].includes((blocker.status || '').toLowerCase()));
  }, [selectedStepBlockers, blockerViewFilter]);

  useEffect(() => {
    if (selectedStepForBlockersId) setBlockerViewFilter('active');
  }, [selectedStepForBlockersId]);

  function getBlockerForm(stepInstanceID: string) {
    return blockerForms[stepInstanceID] || {
      title: '',
      description: '',
    };
  }

  async function loadPipeline(instanceIdOrName: string, options?: PipelineLoadOptions) {
    const lookup = instanceIdOrName.trim();
    if (!lookup) {
      if (!options?.suppressMissingLookupNotice) {
        notify({ kind: 'info', title: 'Missing instance lookup', description: 'Select an onboarding instance first.' });
      }
      return;
    }

    setPipelineLoading(true);
    try {
      const detail = await apiRequest<OnboardingInstanceDetailResponse>({
        path: `/onboarding-instances/${encodeLookup(lookup)}`,
        userId,
      });
      setOnboardingDetail(detail);
      setSelectedInstanceId(detail.onboarding_instance.instance_id);
      setSelectedPhaseInstanceId((current) => {
        if (!current) return null;
        return detail.onboarding_instance.phases.some((phase) => phase.phase_instance_id === current)
          ? current
          : null;
      });
      setClientInstances((prev) => {
        const nextInstance = detail.onboarding_instance;
        const rest = prev.filter((item) => item.instance_id !== nextInstance.instance_id);
        return [nextInstance, ...rest];
      });
    } catch (error) {
      if (!options?.silent) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
      setOnboardingDetail(null);
      setSelectedPhaseInstanceId(null);
    } finally {
      setPipelineLoading(false);
    }
  }

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        let row: Client | null = null;
        try {
          row = await apiRequest<Client>({ path: `/clients/${client_id}`, userId });
        } catch {
          row = null;
        }

        let instances: OnboardingInstance[] = [];
        try {
          instances = await apiRequest<OnboardingInstance[]>({
            path: '/onboarding-instances',
            userId,
            query: { search: row?.name || undefined, limit: 200, offset: 0 },
          });
        } catch {
          instances = [];
        }

        const fallbackClientFromInstance = instances.find((item) => item.client_id === client_id);
        const resolvedClient: Client | null = row || (fallbackClientFromInstance ? {
          client_id,
          name: fallbackClientFromInstance.client_name || `Client ${client_id.slice(0, 8)}`,
          status: 'active',
        } : null);

        setClient(resolvedClient);
        setSelectedPhaseInstanceId(null);

        const assignedInstances = instances.filter(
          (item) =>
            item.client_id === client_id ||
            Boolean(resolvedClient?.name) && (item.client_name || '').toLowerCase() === (resolvedClient?.name || '').toLowerCase(),
        );

        setClientInstances(assignedInstances);
        if (assignedInstances.length > 0) {
          const preferred = assignedInstances[0];
          setSelectedInstanceId(preferred.instance_id);
          await loadPipeline(preferred.instance_id, { silent: true, suppressMissingLookupNotice: true });
        } else {
          setSelectedInstanceId('');
          setOnboardingDetail(null);
        }

        if (!resolvedClient && assignedInstances.length === 0) {
          notify({ kind: 'error', title: 'Client workspace unavailable', description: 'Could not load client record or onboarding instances for this user.' });
        }
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
        setClient(null);
        setClientInstances([]);
        setSelectedInstanceId('');
        setOnboardingDetail(null);
        setSelectedPhaseInstanceId(null);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [client_id, userId, notify]);

  async function updateStepStatus(step: StepInstance) {
    const newStatus = statusInputs[step.step_instance_id];
    if (!newStatus || newStatus === step.status) {
      notify({ kind: 'info', title: 'No change', description: 'Select a different status first.' });
      return;
    }

    if (!isActionableStepStatus(newStatus)) {
      notify({ kind: 'info', title: 'Status not allowed', description: 'Use not_started, in_progress, or completed.' });
      return;
    }

    if (step.status === 'blocked' && newStatus === 'completed') {
      notify({ kind: 'info', title: 'Blocked step', description: 'Resolve blockers before marking this step completed.' });
      return;
    }

    setPipelineLoading(true);
    try {
      const result = await apiRequest<UpdateStepStatusResponse>({
        path: `/step-instances/${step.step_instance_id}/status`,
        method: 'PATCH',
        userId,
        body: { status: newStatus, completion_method: 'manual' },
      });

      const parts: string[] = [];
      if (result.phase_auto_completed) parts.push('phase auto-completed');
      if (result.phase_reopened) parts.push('phase reopened');
      if (result.next_phase_activated) parts.push('next phase activated');

      notify({
        kind: 'success',
        title: 'Step status updated',
        description: parts.length > 0 ? parts.join(', ') : undefined,
      });

      if (onboardingDetail) {
        await loadPipeline(onboardingLookupValue(onboardingDetail.onboarding_instance), { suppressMissingLookupNotice: true });
      }
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
    }
  }

  async function createStepBlocker(step: StepInstance) {
    const form = getBlockerForm(step.step_instance_id);
    const title = form.title.trim();

    if (!title) {
      notify({ kind: 'info', title: 'Blocker title required', description: 'Enter a blocker title before saving.' });
      return;
    }

    const payload: CreateStepBlockerPayload = {
      title,
      description: form.description.trim() || undefined,
    };

    setPipelineLoading(true);
    try {
      await apiRequest({
        path: `/step-instances/${step.step_instance_id}/blockers`,
        method: 'POST',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Blocker added' });
      setBlockerForms((prev) => ({
        ...prev,
        [step.step_instance_id]: { title: '', description: '' },
      }));
      if (onboardingDetail) {
        await loadPipeline(onboardingLookupValue(onboardingDetail.onboarding_instance), { suppressMissingLookupNotice: true });
      }
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
    }
  }

  if (loading) return <LoadingState label="Loading client workspace..." />;

  if (!client) {
    return (
      <article className="card blocked">
        <h3>Client not found</h3>
        <p className="muted">Could not load client details.</p>
      </article>
    );
  }

  return (
    <section className="stack">
        <AdminPageIntro
          label="Client Workspace"
          title={client.name}
          description="Track onboarding progress, update your active tasks, and flag blockers when you need support."
          actions={(
            <>
              <CopyIdButton value={client.client_id} />
              <Link href="/admin/clients" className="button button-secondary">Admin Directory</Link>
            </>
          )}
          pulse
          metrics={(
            <>
              <div className="workspace-metric-chip">
                <span>client status</span>
                <strong>{client.status}</strong>
                <span>live status from the shared onboarding system</span>
              </div>
              <div className="workspace-metric-chip">
                <span>active phases</span>
                <strong>{activePipelinePhaseCount}</strong>
                <span>currently in progress or blocked</span>
              </div>
            </>
          )}
        />

        <article className="card workspace-section workspace-detail-grid">
          <p><strong>Business Email:</strong> {client.business_email || '-'}</p>
          <p><strong>Primary Contact:</strong> {client.primary_contact_name || '-'}</p>
          <p><strong>Primary Contact Email:</strong> {client.primary_contact_email || '-'}</p>
          <p><strong>Phone:</strong> {client.phone_number || '-'}</p>
          <p><strong>Country / Region:</strong> {client.country_region || '-'}</p>
          <p><strong>Time Zone:</strong> {client.time_zone || '-'}</p>
          <p><strong>Created:</strong> {formatDate(client.created_at)}</p>
          <p><strong>Updated:</strong> {formatDate(client.updated_at)}</p>
        </article>

        <article className="card workspace-section stack-sm">
          <div className="workspace-section-header">
            <div className="workspace-section-heading">
              <h3>Onboarding Instance</h3>
              <p className="workspace-section-copy">
                Switch between your existing onboarding instances and inspect live progress without admin-only controls.
              </p>
            </div>
          </div>

          <label className="field">
            <span>Existing onboarding instance</span>
            <select
              value={selectedInstanceId}
              onChange={(event) => {
                const nextValue = event.target.value;
                setSelectedInstanceId(nextValue);
                setSelectedPhaseInstanceId(null);
                if (!nextValue) {
                  setOnboardingDetail(null);
                  return;
                }
                loadPipeline(nextValue, { suppressMissingLookupNotice: true });
              }}
              disabled={clientInstances.length === 0}
            >
              <option value="">
                {clientInstances.length === 0 ? 'No onboarding instances yet' : 'Select an instance'}
              </option>
              {clientInstances.map((item) => (
                <option key={item.instance_id} value={item.instance_id}>
                  {instanceDisplayName(item)} · {(item.status || 'unknown')} {item.start_date ? `· ${formatDate(item.start_date)}` : ''}
                </option>
              ))}
            </select>
          </label>

          <div className="inline-actions">
            <button
              className="button button-secondary"
              type="button"
              disabled={!onboardingDetail}
              onClick={() => {
                if (!onboardingDetail) return;
                loadPipeline(onboardingLookupValue(onboardingDetail.onboarding_instance));
              }}
            >
              Refresh
            </button>
          </div>
        </article>

        {pipelineLoading ? <LoadingState label="Loading onboarding pipeline..." /> : null}

        {onboardingDetail ? (
          <>
            <article className="card workspace-section workspace-section-dark stack-sm">
              <div>
                <div>
                  <h3>Pipeline Progress</h3>
                  <p className="workspace-section-copy">
                    instance: {instanceDisplayName(onboardingDetail.onboarding_instance)} · status: {onboardingDetail.onboarding_instance.status}
                  </p>
                </div>
              </div>

              <div className="stats-grid">
                <div className="stat-card">
                  <p>Tasks</p>
                  <strong>
                    {onboardingDetail.progress.completed_tasks}/{onboardingDetail.progress.total_tasks}
                  </strong>
                </div>
                <div className="stat-card">
                  <p>Phases</p>
                  <strong>
                    {onboardingDetail.progress.completed_phases}/{onboardingDetail.progress.total_phases}
                  </strong>
                </div>
                <div className="stat-card">
                  <p>Task Completion</p>
                  <strong>{Math.round(onboardingDetail.progress.task_completion_percent)}%</strong>
                </div>
                <div className="stat-card">
                  <p>Overall</p>
                  <strong>{onboardingDetail.progress.is_complete ? 'Complete' : 'In Progress'}</strong>
                </div>
              </div>
            </article>

            <article className="card workspace-section template-flow-stage">
              <div className="inline-actions spread template-flow-stage-header">
                <div className="workspace-section-heading">
                  <h3>Instance Flow</h3>
                  <p className="workspace-section-copy">
                    Preview each phase at a glance, then drill into the full step list below when you want to update progress.
                  </p>
                </div>
                <div className="template-flow-overview">
                  <div className="template-flow-overview-pill">
                    <span>Instance</span>
                    <strong>{instanceDisplayName(onboardingDetail.onboarding_instance)}</strong>
                  </div>
                  <div className="template-flow-overview-pill">
                    <span>Completion</span>
                    <strong>{Math.round(onboardingDetail.progress.task_completion_percent)}%</strong>
                  </div>
                  <div className="template-flow-overview-pill">
                    <span>Active Phases</span>
                    <strong>{activePipelinePhaseCount}</strong>
                  </div>
                </div>
              </div>

              {orderedPipelinePhases.length === 0 ? <EmptyState label="No phases found for this pipeline." /> : (
                <div className="template-flow-scroll" role="region" aria-label={`${client.name} onboarding instance flow`}>
                  <div className="template-flow-track">
                    {orderedPipelinePhases.map((phase, index) => {
                      const summary = summarizeInstancePhase(phase);
                      const previewSteps = phase.steps.slice(0, 3);

                      return (
                        <div key={phase.phase_instance_id} className="panel template-flow-node instance-flow-node">
                          <div className="template-flow-node-shell">
                            <button
                              type="button"
                              className="template-flow-node-trigger"
                              aria-label={`Preview phase ${phase.name}`}
                              onClick={() => setSelectedPhaseInstanceId(phase.phase_instance_id)}
                            >
                              <div className="template-flow-node-top">
                                <span className="template-flow-node-order">{String(index + 1).padStart(2, '0')}</span>
                                <span className="template-flow-node-preview-link">Preview Phase</span>
                              </div>

                              <div className="template-flow-node-copy">
                                <p className="template-flow-node-kicker">Instance Phase {index + 1}</p>
                                <h4 className="template-flow-node-title">{phase.name}</h4>
                                <div className="inline-actions instance-flow-phase-tags">
                                  <AdminStatusPill value={phase.status} />
                                  {phase.is_client_specific ? <AdminStatusPill value="client specific" /> : null}
                                </div>
                                <p className="template-flow-node-description">
                                  {summary.completedSteps}/{summary.totalSteps} steps resolved · {summary.activeSteps} active · {summary.blockedSteps} blocked
                                </p>
                              </div>

                              <div className="template-flow-node-stats" aria-hidden="true">
                                <div>
                                  <span>Steps</span>
                                  <strong>{summary.totalSteps}</strong>
                                </div>
                                <div>
                                  <span>Resolved</span>
                                  <strong>{summary.completedSteps}</strong>
                                </div>
                                <div>
                                  <span>Status</span>
                                  <strong>{phase.status.replace(/_/g, ' ')}</strong>
                                </div>
                              </div>

                              <div className="instance-flow-preview-list">
                                {previewSteps.map((step) => (
                                  <div key={step.step_instance_id} className="instance-flow-preview-step">
                                    <span className="template-flow-preview-order">{step.step_order}</span>
                                    <div className="instance-flow-preview-step-copy">
                                      <span className="instance-flow-preview-step-name">{step.name}</span>
                                      <span className="instance-flow-preview-step-meta">
                                        {step.responsibility} · {step.owner_user_id || 'Unassigned'}
                                      </span>
                                    </div>
                                    <AdminStatusPill value={step.status} />
                                  </div>
                                ))}
                                {phase.steps.length > previewSteps.length ? (
                                  <p className="template-flow-preview-more">
                                    +{phase.steps.length - previewSteps.length} more steps in this phase
                                  </p>
                                ) : null}
                              </div>
                            </button>

                            <div className="template-flow-node-footer">
                              <CopyIdButton value={phase.phase_instance_id} />
                              <Link href="#client-workspace" className="button button-ghost">
                                More Info
                              </Link>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </article>

            <article id="client-workspace" className="card workspace-section workspace-section-dark stack-sm">
              <div className="workspace-section-header">
                <div className="workspace-section-heading">
                  <h3>Your Step Workspace</h3>
                  <p className="workspace-section-copy">
                    Update step status, monitor owners, and report blockers. Admin-only controls are intentionally hidden in this view.
                  </p>
                </div>
              </div>

              {orderedPipelinePhases.length === 0 ? <EmptyState label="No phases found for this pipeline." /> : null}
              {orderedPipelinePhases.map((phase) => (
                <div key={phase.phase_instance_id} className="panel subtle stack-sm">
                  <div className="inline-actions spread">
                    <div>
                      <div className="inline-actions">
                        <p className="row-title">
                          {phase.phase_order}. {phase.name}
                        </p>
                        <AdminStatusPill value={phase.status} />
                        {phase.is_client_specific ? <AdminStatusPill value="client specific" /> : null}
                      </div>
                      <p className="muted">
                        status: {phase.status}
                        {phase.completed_at ? ` · completed: ${formatDate(phase.completed_at)}` : null}
                      </p>
                    </div>
                    <CopyIdButton value={phase.phase_instance_id} />
                  </div>

                  {phase.description ? <p className="muted">{phase.description}</p> : null}
                  {phase.steps.length === 0 ? <EmptyState label="No steps in this phase." /> : null}

                  {phase.steps.map((step) => {
                    const stepBlockers = (step.blockers || [])
                      .slice()
                      .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
                    const openBlockerCount = stepBlockers.filter((item) => ['open', 'in_progress'].includes((item.status || '').toLowerCase())).length;
                    const selectedStatus = statusInputs[step.step_instance_id] ?? step.status;

                    return (
                      <div key={step.step_instance_id} className="list-row">
                        <div>
                          <div className="inline-actions">
                            <p className="row-title">
                              {step.step_order}. {step.name}
                            </p>
                            <AdminStatusPill value={step.status} />
                          </div>
                          <p className="muted">
                            status: {step.status} · responsibility: {step.responsibility} · owner: {step.owner_user_id || '-'}
                            {step.closed_at ? ` · completed: ${formatDate(step.closed_at)}` : null}
                          </p>
                        </div>

                        <div className="inline-actions">
                          <CopyIdButton value={step.step_instance_id} />
                          <select
                            value={selectedStatus}
                            onChange={(event) =>
                              setStatusInputs((prev) => ({
                                ...prev,
                                [step.step_instance_id]: event.target.value,
                              }))
                            }
                          >
                            <option value="not_started">not_started</option>
                            <option value="in_progress">in_progress</option>
                            <option value="completed" disabled={step.status === 'blocked'}>completed</option>
                          </select>
                          <button
                            className="button button-secondary"
                            type="button"
                            onClick={() => updateStepStatus(step)}
                            disabled={selectedStatus === step.status}
                          >
                            Update Status
                          </button>
                          <button
                            className="button button-secondary"
                            type="button"
                            onClick={() => setSelectedStepForBlockersId(step.step_instance_id)}
                          >
                            Blockers ({stepBlockers.length})
                          </button>
                          {openBlockerCount > 0 ? <span className="muted">active blockers: {openBlockerCount}</span> : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </article>

            <Modal
              open={Boolean(selectedPreviewPhase)}
              title={selectedPreviewPhase ? `${selectedPreviewPhasePosition}. ${selectedPreviewPhase.name}` : 'Phase Preview'}
              description={selectedPreviewPhase ? (
                <>
                  Live phase snapshot for {instanceDisplayName(onboardingDetail.onboarding_instance)}.
                </>
              ) : undefined}
              onClose={() => setSelectedPhaseInstanceId(null)}
            >
              {selectedPreviewPhase && selectedPreviewPhaseSummary ? (
                <div className="stack-sm">
                  <div className="template-phase-modal-grid">
                    <div className="workspace-metric-chip">
                      <span>phase status</span>
                      <strong>{selectedPreviewPhase.status.replace(/_/g, ' ')}</strong>
                      <span>current live state for this onboarding segment</span>
                    </div>
                    <div className="workspace-metric-chip">
                      <span>step completion</span>
                      <strong>{selectedPreviewPhaseSummary.completedSteps}/{selectedPreviewPhaseSummary.totalSteps}</strong>
                      <span>resolved steps including skipped work</span>
                    </div>
                    <div className="workspace-metric-chip">
                      <span>phase type</span>
                      <strong>{selectedPreviewPhase.is_client_specific ? 'Client Specific' : 'Template Derived'}</strong>
                      <span>shows whether this segment was added for this client</span>
                    </div>
                  </div>

                  {selectedPreviewPhase.steps.length === 0 ? (
                    <div className="empty-panel">
                      <p className="row-title">No steps in this phase yet.</p>
                    </div>
                  ) : (
                    <div className="template-phase-step-list">
                      {selectedPreviewPhase.steps.map((step) => (
                        <div key={step.step_instance_id} className="list-row template-phase-step-row">
                          <div className="template-phase-step-copy">
                            <p className="template-phase-step-title">{step.step_order}. {step.name}</p>
                            <div className="inline-actions template-phase-step-meta">
                              <AdminStatusPill value={step.status} />
                              <span className="instance-flow-step-inline-meta">{step.responsibility}</span>
                              {step.owner_user_id ? <span className="instance-flow-step-inline-meta">{step.owner_user_id}</span> : null}
                            </div>
                            <p className="muted">
                              status: {step.status} · responsibility: {step.responsibility} · owner: {step.owner_user_id || '-'}
                              {step.closed_at ? ` · completed: ${formatDate(step.closed_at)}` : null}
                            </p>
                          </div>
                          <CopyIdButton value={step.step_instance_id} />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="inline-actions modal-actions">
                    <CopyIdButton value={selectedPreviewPhase.phase_instance_id} />
                    <Link href="#client-workspace" className="button button-primary" onClick={() => setSelectedPhaseInstanceId(null)}>
                      More Info
                    </Link>
                  </div>
                </div>
              ) : null}
            </Modal>

            <Modal
              open={Boolean(selectedStepForBlockers)}
              title={selectedStepForBlockers ? 'Blockers · ' + selectedStepForBlockers.step_order + '. ' + selectedStepForBlockers.name : 'Step Blockers'}
              description={selectedStepForBlockers ? (
                <>
                  Report blockers to keep your onboarding timeline accurate and visible.
                </>
              ) : undefined}
              onClose={() => setSelectedStepForBlockersId(null)}
            >
              {selectedStepForBlockers ? (
                <div className="stack-sm blocker-modal-body">
                  <div className="card blocked">
                    <p className="row-title">Add Blocker</p>
                    <p className="muted">Use this when progress is blocked by dependency, client input, or technical issues.</p>
                    <div className="inline-actions">
                      <input
                        className="search-input"
                        style={{ minWidth: 220 }}
                        placeholder="blocker title"
                        value={getBlockerForm(selectedStepForBlockers.step_instance_id).title}
                        onChange={(event) =>
                          setBlockerForms((prev) => ({
                            ...prev,
                            [selectedStepForBlockers.step_instance_id]: {
                              ...getBlockerForm(selectedStepForBlockers.step_instance_id),
                              title: event.target.value,
                            },
                          }))
                        }
                      />
                      <input
                        className="search-input"
                        style={{ minWidth: 260 }}
                        placeholder="description (optional)"
                        value={getBlockerForm(selectedStepForBlockers.step_instance_id).description}
                        onChange={(event) =>
                          setBlockerForms((prev) => ({
                            ...prev,
                            [selectedStepForBlockers.step_instance_id]: {
                              ...getBlockerForm(selectedStepForBlockers.step_instance_id),
                              description: event.target.value,
                            },
                          }))
                        }
                      />
                      <button className="button button-primary" type="button" onClick={() => createStepBlocker(selectedStepForBlockers)}>
                        Create Blocker
                      </button>
                    </div>
                  </div>

                  <div className="inline-actions spread">
                    <div className="inline-actions">
                      <button
                        className={blockerViewFilter === 'active' ? 'button button-primary' : 'button button-secondary'}
                        type="button"
                        onClick={() => setBlockerViewFilter('active')}
                      >
                        Active ({selectedStepBlockerCounts.active})
                      </button>
                      <button
                        className={blockerViewFilter === 'resolved' ? 'button button-primary' : 'button button-secondary'}
                        type="button"
                        onClick={() => setBlockerViewFilter('resolved')}
                      >
                        Closed ({selectedStepBlockerCounts.resolved})
                      </button>
                      <button
                        className={blockerViewFilter === 'all' ? 'button button-primary' : 'button button-secondary'}
                        type="button"
                        onClick={() => setBlockerViewFilter('all')}
                      >
                        All ({selectedStepBlockerCounts.all})
                      </button>
                    </div>
                    <p className="muted">showing {blockerViewFilter} blockers for this step</p>
                  </div>

                  {filteredStepBlockers.length === 0 ? (
                    <div className="empty-panel">
                      <p className="row-title">No blockers in this view.</p>
                      <p className="muted">
                        {blockerViewFilter === 'resolved'
                          ? 'No closed blockers yet. Switch to Active or All to review open ones.'
                          : blockerViewFilter === 'active'
                            ? 'No active blockers right now. Use Create Blocker above to open a new one.'
                            : 'This step has no blockers yet. Use Create Blocker above to start tracking one.'}
                      </p>
                    </div>
                  ) : (
                    <div className="template-phase-step-list">
                      {filteredStepBlockers.map((blocker: StepBlocker) => (
                        <div key={blocker.blocker_id} className="list-row">
                          <div className="inline-actions spread">
                            <div>
                              <p className="row-title">{blocker.title}</p>
                              {blocker.description ? <p className="muted">{blocker.description}</p> : null}
                              <p className="muted">
                                status: {blocker.status} · age: {formatBlockerAge(blocker.age_seconds)} · created: {blocker.created_at ? formatDate(blocker.created_at) : '-'}
                                {blocker.resolved_at ? ' · resolved: ' + formatDate(blocker.resolved_at) : ''}
                              </p>
                              {blocker.resolution_notes ? (
                                <p className="muted">resolution notes: {blocker.resolution_notes}</p>
                              ) : null}
                            </div>
                            <div className="inline-actions">
                              <AdminStatusPill value={blocker.status} />
                              <CopyIdButton value={blocker.blocker_id} />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </Modal>
          </>
        ) : (
          <article className="card workspace-section">
            <EmptyState label="No onboarding instance loaded yet." />
          </article>
        )}
    </section>
  );
}
