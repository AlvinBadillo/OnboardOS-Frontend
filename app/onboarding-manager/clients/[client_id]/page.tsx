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
  CloseStepBlockerPayload,
  CompletePhaseResponse,
  CreateOnboardingInstancePayload,
  CreateStepBlockerPayload,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  OnboardingTemplate,
  PhaseInstance,
  StepBlocker,
  StepInstance,
  UpdateStepBlockerStatusPayload,
  UpdateStepStatusResponse,
  User,
} from '../../../../types';

type OwnerInputState = Record<string, { owner_user_id: string; reason: string }>;
type StatusInputState = Record<string, string>;
type NotesInputState = Record<string, string>;
type BlockerFormState = Record<string, { title: string; description: string }>;
type BlockerActionFormState = Record<string, { status: string; resolution_notes: string; reason: string }>;
type BlockerViewFilter = 'active' | 'resolved' | 'all';

function encodeLookup(value: string): string {
  return encodeURIComponent(value.trim());
}

function normalizeStatus(value?: string | null) {
  return (value || 'unknown').toLowerCase();
}

function isActiveWorkStatus(value?: string | null) {
  const status = normalizeStatus(value);
  return status === 'active' || status === 'in_progress';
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
  const [statusInputs, setStatusInputs] = useState<StatusInputState>({});
  const [noteInputs, setNoteInputs] = useState<NotesInputState>({});
  const [blockerForms, setBlockerForms] = useState<BlockerFormState>({});
  const [blockerActionForms, setBlockerActionForms] = useState<BlockerActionFormState>({});
  const [selectedStepForBlockersId, setSelectedStepForBlockersId] = useState<string | null>(null);
  const [blockerViewFilter, setBlockerViewFilter] = useState<BlockerViewFilter>('active');

  const usersByID = useMemo(() => {
    const map = new Map<string, User>();
    for (const user of users) map.set(user.user_id, user);
    return map;
  }, [users]);

  function formatOwnerName(ownerUserId?: string | null, fallback = 'unassigned') {
    if (!ownerUserId) return fallback;
    return usersByID.get(ownerUserId)?.name || ownerUserId;
  }

  const orderedInstances = useMemo(
    () => sortInstancesByStartDate(clientInstances),
    [clientInstances],
  );
  const activeInstancesCount = useMemo(
    () =>
      orderedInstances.filter((instance) => isActiveWorkStatus(instance.status)).length,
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
          .map((step) => ({
            phaseId: phase.phase_instance_id,
            phaseName: phase.name,
            phaseStatus: phase.status,
            step,
          })),
      ),
    [orderedPhases],
  );

  const selectedStepForBlockers = useMemo(
    () => flattenedSteps.find(({ step }) => step.step_instance_id === selectedStepForBlockersId)?.step || null,
    [flattenedSteps, selectedStepForBlockersId],
  );

  const selectedStepBlockers = useMemo(
    () =>
      (selectedStepForBlockers?.blockers || [])
        .slice()
        .sort((left, right) => {
          const leftStamp = left.created_at ? Date.parse(left.created_at) : 0;
          const rightStamp = right.created_at ? Date.parse(right.created_at) : 0;
          return rightStamp - leftStamp;
        }),
    [selectedStepForBlockers],
  );

  const selectedStepBlockerCounts = useMemo(() => {
    const counts = { all: selectedStepBlockers.length, active: 0, resolved: 0 };
    for (const blocker of selectedStepBlockers) {
      const normalized = (blocker.status || '').toLowerCase();
      if (['resolved', 'closed'].includes(normalized)) counts.resolved += 1;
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

  function getBlockerForm(stepInstanceID: string) {
    return blockerForms[stepInstanceID] || {
      title: '',
      description: '',
    };
  }

  function getBlockerActionForm(blocker: StepBlocker) {
    return blockerActionForms[blocker.blocker_id] || {
      status: (blocker.status || 'open').toLowerCase(),
      resolution_notes: blocker.resolution_notes || '',
      reason: '',
    };
  }

  function formatBlockerAge(ageSeconds?: number) {
    if (typeof ageSeconds !== 'number' || Number.isNaN(ageSeconds) || ageSeconds < 0) return '-';
    if (ageSeconds < 60) return `${ageSeconds}s`;
    if (ageSeconds < 3600) return `${Math.floor(ageSeconds / 60)}m`;
    if (ageSeconds < 86400) return `${Math.floor(ageSeconds / 3600)}h`;
    return `${Math.floor(ageSeconds / 86400)}d`;
  }

  function notifyApiError(error: unknown, fallbackTitle: string) {
    if (error instanceof ApiError && error.status === 403) {
      notify({
        kind: 'error',
        title: 'Insufficient permissions',
        description: `${fallbackTitle} is not allowed for your current role or scope.`,
      });
      return;
    }
    const msg = normalizeErrorMessage(error);
    notify({ kind: 'error', title: msg.title, description: msg.description });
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
      notifyApiError(error, 'Owner assignment');
    } finally {
      setPipelineLoading(false);
    }
  }

  async function updateStepStatus(step: StepInstance) {
    const newStatus = statusInputs[step.step_instance_id];
    if (!newStatus || newStatus === step.status) {
      notify({ kind: 'info', title: 'No change', description: 'Select a different status first.' });
      return;
    }
    if (step.status === 'blocked' && newStatus === 'completed') {
      notify({ kind: 'info', title: 'Not allowed', description: 'Blocked tasks cannot be completed directly.' });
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
      notify({ kind: 'success', title: 'Task status updated', description: parts.join(', ') || undefined });
      if (selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
    } catch (error) {
      notifyApiError(error, 'Status update');
    } finally {
      setPipelineLoading(false);
    }
  }

  async function updateStepNotes(step: StepInstance) {
    const notes = noteInputs[step.step_instance_id] ?? step.notes ?? '';

    setPipelineLoading(true);
    try {
      await apiRequest<StepInstance>({
        path: `/step-instances/${step.step_instance_id}/notes`,
        method: 'PATCH',
        userId,
        body: { notes },
      });
      notify({ kind: 'success', title: 'Task notes saved' });
      if (selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
    } catch (error) {
      notifyApiError(error, 'Notes update');
    } finally {
      setPipelineLoading(false);
    }
  }

  async function completePhase(phase: PhaseInstance, override: boolean) {
    if (phase.status === 'completed') {
      notify({ kind: 'info', title: 'Already completed', description: 'This phase is already completed.' });
      return;
    }

    let reason: string | undefined;
    if (override) {
      const incomplete = phase.steps.filter((s) => s.status !== 'completed' && s.status !== 'skipped');
      const taskList = incomplete.map((s) => `• ${s.name} (${s.status})`).join('\n');
      const prompt = taskList
        ? `Override complete with ${incomplete.length} incomplete task(s):\n${taskList}\n\nEnter a reason (required):`
        : 'Enter a reason for override completion (required):';
      const input = window.prompt(prompt);
      if (input === null) return;
      reason = input.trim();
      if (!reason) {
        notify({ kind: 'info', title: 'Reason required', description: 'A reason is required for override completion.' });
        return;
      }
    } else if (!window.confirm(`Complete phase "${phase.name}"?`)) {
      return;
    }

    setPipelineLoading(true);
    try {
      const result = await apiRequest<CompletePhaseResponse>({
        path: `/phase-instances/${phase.phase_instance_id}/complete`,
        method: 'PATCH',
        userId,
        body: { reason, override },
      });
      const parts: string[] = ['Phase completed'];
      if (result.next_phase_activated) parts.push('next phase activated');
      if (result.onboarding_completed) parts.push('onboarding completed');
      if (result.incomplete_tasks.length > 0) parts.push(`${result.incomplete_tasks.length} task(s) were incomplete`);
      notify({ kind: 'success', title: parts[0], description: parts.slice(1).join(', ') || undefined });
      if (selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
    } catch (error) {
      notifyApiError(error, 'Phase completion');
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
      description: optionalString(form.description),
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
      if (selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
    } catch (error) {
      notifyApiError(error, 'Blocker creation');
    } finally {
      setPipelineLoading(false);
    }
  }

  async function updateStepBlockerStatus(blocker: StepBlocker) {
    const form = getBlockerActionForm(blocker);
    const status = form.status.trim().toLowerCase();
    const allowedStatuses = ['open', 'in_progress', 'resolved'];
    if (!allowedStatuses.includes(status)) {
      notify({ kind: 'info', title: 'Invalid blocker status', description: 'Use open, in_progress, or resolved.' });
      return;
    }
    if (status === 'resolved' && !form.resolution_notes.trim()) {
      notify({ kind: 'info', title: 'Resolution notes required', description: 'resolution_notes is required when resolving a blocker.' });
      return;
    }

    const payload: UpdateStepBlockerStatusPayload = {
      status,
      resolution_notes: optionalString(form.resolution_notes),
      reason: optionalString(form.reason),
    };

    setPipelineLoading(true);
    try {
      const updated = await apiRequest<StepBlocker>({
        path: `/step-blockers/${blocker.blocker_id}/status`,
        method: 'PATCH',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Blocker status updated' });
      setBlockerActionForms((prev) => ({
        ...prev,
        [blocker.blocker_id]: {
          status: (updated.status || status).toLowerCase(),
          resolution_notes: updated.resolution_notes || '',
          reason: '',
        },
      }));
      if (selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
    } catch (error) {
      notifyApiError(error, 'Blocker status update');
    } finally {
      setPipelineLoading(false);
    }
  }

  async function closeStepBlocker(blocker: StepBlocker) {
    const form = getBlockerActionForm(blocker);
    const resolutionNotes = form.resolution_notes.trim();
    if (!resolutionNotes) {
      notify({ kind: 'info', title: 'Resolution notes required', description: 'Add resolution notes before closing a blocker.' });
      return;
    }

    const payload: CloseStepBlockerPayload = {
      resolution_notes: resolutionNotes,
      reason: optionalString(form.reason),
    };

    setPipelineLoading(true);
    try {
      const updated = await apiRequest<StepBlocker>({
        path: `/step-blockers/${blocker.blocker_id}/close`,
        method: 'POST',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Blocker closed' });
      setBlockerActionForms((prev) => ({
        ...prev,
        [blocker.blocker_id]: {
          status: (updated.status || 'resolved').toLowerCase(),
          resolution_notes: updated.resolution_notes || resolutionNotes,
          reason: '',
        },
      }));
      if (selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
    } catch (error) {
      notifyApiError(error, 'Blocker closure');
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
            Medido Onboarding Manager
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
              <span>{activeInstancesCount} currently active/in progress</span>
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

            {flattenedSteps.map(({ phaseId, phaseName, phaseStatus, step }) => {
              const ownerInput = getOwnerInput(step);
              const ownerLabel = formatOwnerName(step.owner_user_id);
              const phase = orderedPhases.find((item) => item.phase_instance_id === phaseId) || null;
              const stepBlockers = (step.blockers || [])
                .filter((blocker) => blocker && blocker.blocker_id)
                .sort((left, right) => {
                  const leftStamp = left.created_at ? Date.parse(left.created_at) : 0;
                  const rightStamp = right.created_at ? Date.parse(right.created_at) : 0;
                  return rightStamp - leftStamp;
                });
              const openBlockerCount = stepBlockers.filter((blocker) => !['resolved', 'closed'].includes((blocker.status || '').toLowerCase())).length;
              const noteValue = noteInputs[step.step_instance_id] ?? step.notes ?? '';

              return (
                <div key={step.step_instance_id} className="list-row">
                  <div>
                    <div className="inline-actions">
                      <p className="row-title">{phaseName} · {step.step_order}. {step.name}</p>
                      <AdminStatusPill value={step.status} />
                    </div>
                    <p className="muted">
                      phase: {phaseStatus} · responsibility: {step.responsibility} · owner: {ownerLabel}
                    </p>
                    {step.description ? <p className="muted">Description: {step.description}</p> : null}
                    {step.notes ? <p className="muted">Notes: {step.notes}</p> : null}
                  </div>
                  <div className="inline-actions" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <CopyIdButton value={step.step_instance_id} />
                    <select
                      value={statusInputs[step.step_instance_id] ?? step.status}
                      onChange={(event) =>
                        setStatusInputs((prev) => ({
                          ...prev,
                          [step.step_instance_id]: event.target.value,
                        }))
                      }
                    >
                      <option value="not_started">not_started</option>
                      <option value="in_progress">in_progress</option>
                      {step.requires_approval ? <option value="submitted">submitted</option> : null}
                      {!step.requires_approval ? <option value="completed" disabled={step.status === 'blocked'}>completed</option> : null}
                      <option value="skipped">skipped</option>
                      <option value="blocked">blocked</option>
                    </select>
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => updateStepStatus(step)}
                      disabled={!statusInputs[step.step_instance_id] || statusInputs[step.step_instance_id] === step.status}
                    >
                      Update Status
                    </button>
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
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => setSelectedStepForBlockersId(step.step_instance_id)}
                    >
                      View Blockers ({stepBlockers.length})
                    </button>
                    {phase ? (
                      <>
                        <button className="button button-secondary" type="button" onClick={() => completePhase(phase, false)}>
                          Complete Phase
                        </button>
                        <button className="button button-ghost" type="button" onClick={() => completePhase(phase, true)}>
                          Override Complete
                        </button>
                      </>
                    ) : null}
                    {openBlockerCount > 0 ? <span className="muted">active blockers: {openBlockerCount}</span> : <span className="muted">no active blockers</span>}
                    <label className="field" style={{ minWidth: 260 }}>
                      <span>Task Notes</span>
                      <textarea
                        rows={3}
                        value={noteValue}
                        onChange={(event) =>
                          setNoteInputs((prev) => ({
                            ...prev,
                            [step.step_instance_id]: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => updateStepNotes(step)}
                      disabled={noteValue === (step.notes || '')}
                    >
                      Save Notes
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </article>

      {selectedStepForBlockers ? (
        <article className="card workspace-section blocked">
          <div className="inline-actions spread">
            <div>
              <h3>Blockers · {selectedStepForBlockers.step_order}. {selectedStepForBlockers.name}</h3>
              <p className="workspace-section-copy">Create, update, and close blockers for the selected step.</p>
            </div>
            <button className="button button-ghost" type="button" onClick={() => setSelectedStepForBlockersId(null)}>
              Close Blocker Panel
            </button>
          </div>

          <div className="inline-actions" style={{ flexWrap: 'wrap' }}>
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
            <p className="muted">showing {blockerViewFilter} blockers</p>
          </div>

          {filteredStepBlockers.length === 0 ? (
            <EmptyState label="No blockers in this view." />
          ) : (
            filteredStepBlockers.map((blocker) => {
              const blockerForm = getBlockerActionForm(blocker);
              const normalizedStatus = (blocker.status || '').toLowerCase();

              return (
                <div key={blocker.blocker_id} className="list-row">
                  <div>
                    <div className="inline-actions">
                      <p className="row-title">{blocker.title}</p>
                      <AdminStatusPill value={blocker.status} />
                    </div>
                    {blocker.description ? <p className="muted">{blocker.description}</p> : null}
                    <p className="muted">
                      status: {blocker.status} · age: {formatBlockerAge(blocker.age_seconds)} · created: {blocker.created_at ? formatDate(blocker.created_at) : '-'}
                      {blocker.resolved_at ? ' · resolved: ' + formatDate(blocker.resolved_at) : ''}
                    </p>
                  </div>
                  <div className="inline-actions" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <select
                      value={blockerForm.status}
                      onChange={(event) =>
                        setBlockerActionForms((prev) => ({
                          ...prev,
                          [blocker.blocker_id]: {
                            ...blockerForm,
                            status: event.target.value,
                          },
                        }))
                      }
                    >
                      <option value="open">open</option>
                      <option value="in_progress">in_progress</option>
                      <option value="resolved">resolved</option>
                    </select>
                    <input
                      className="search-input"
                      style={{ minWidth: 220 }}
                      placeholder="resolution notes"
                      value={blockerForm.resolution_notes}
                      onChange={(event) =>
                        setBlockerActionForms((prev) => ({
                          ...prev,
                          [blocker.blocker_id]: {
                            ...blockerForm,
                            resolution_notes: event.target.value,
                          },
                        }))
                      }
                    />
                    <input
                      className="search-input"
                      style={{ minWidth: 190 }}
                      placeholder="reason (optional)"
                      value={blockerForm.reason}
                      onChange={(event) =>
                        setBlockerActionForms((prev) => ({
                          ...prev,
                          [blocker.blocker_id]: {
                            ...blockerForm,
                            reason: event.target.value,
                          },
                        }))
                      }
                    />
                    <button className="button button-secondary" type="button" onClick={() => updateStepBlockerStatus(blocker)}>
                      Update Blocker
                    </button>
                    <button
                      className="button button-primary"
                      type="button"
                      disabled={normalizedStatus === 'resolved'}
                      onClick={() => closeStepBlocker(blocker)}
                    >
                      {normalizedStatus === 'resolved' ? 'Closed' : 'Close Blocker'}
                    </button>
                    <CopyIdButton value={blocker.blocker_id} />
                  </div>
                </div>
              );
            })
          )}
        </article>
      ) : null}
    </section>
  );
}
