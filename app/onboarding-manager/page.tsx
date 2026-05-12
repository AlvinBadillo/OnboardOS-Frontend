'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../components/admin/admin-primitives';
import { useDevUser } from '../../components/providers/dev-user-context';
import { useToast } from '../../components/providers/toast-context';
import CopyIdButton from '../../components/ui/copy-id-button';
import Pagination from '../../components/ui/pagination';
import { EmptyState, LoadingState } from '../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import {
  ApiError,
  AssignStepOwnerPayload,
  CloseStepBlockerPayload,
  StepApproval,
  Client,
  CompletePhaseResponse,
  CreateStepBlockerPayload,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  PhaseInstance,
  StepBlocker,
  StepInstance,
  UpdateStepBlockerStatusPayload,
  UpdateStepStatusResponse,
  User,
} from '../../types';

const DIRECTORY_PAGE_SIZE = 10;
const FETCH_LIMIT = 200;

type OwnerInputState = Record<string, { owner_user_id: string; reason: string }>;
type ApprovalNoteInputs = Record<string, string>;
type StatusInputState = Record<string, string>;
type NotesInputState = Record<string, string>;
type BlockerFormState = Record<string, { title: string; description: string }>;
type BlockerActionFormState = Record<string, { status: string; resolution_notes: string; reason: string }>;
type BlockerViewFilter = 'active' | 'resolved' | 'all';
type ClientFilter = 'all' | 'unassigned_work' | 'assigned_work';

type ClientOnboardingRow = {
  client: Client;
  latestInstance: OnboardingInstance | null;
  activeCount: number;
  totalInstances: number;
  unassignedSteps: number;
  totalSteps: number;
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

function isActiveWorkStatus(value?: string | null) {
  const status = normalizeStatus(value);
  return status === 'active' || status === 'in_progress';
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
  const pipelineSectionRef = useRef<HTMLElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [instances, setInstances] = useState<OnboardingInstance[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<StepApproval[]>([]);
  const [approvalsError, setApprovalsError] = useState<string | null>(null);
  const [approvalNotes, setApprovalNotes] = useState<ApprovalNoteInputs>({});
  const [updatingApprovalId, setUpdatingApprovalId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [selectedInstanceId, setSelectedInstanceId] = useState('');
  const [instanceDetail, setInstanceDetail] = useState<OnboardingInstanceDetailResponse | null>(null);
  const [ownerInputs, setOwnerInputs] = useState<OwnerInputState>({});
  const [statusInputs, setStatusInputs] = useState<StatusInputState>({});
  const [noteInputs, setNoteInputs] = useState<NotesInputState>({});
  const [blockerForms, setBlockerForms] = useState<BlockerFormState>({});
  const [blockerActionForms, setBlockerActionForms] = useState<BlockerActionFormState>({});
  const [selectedStepForBlockersId, setSelectedStepForBlockersId] = useState<string | null>(null);
  const [blockerViewFilter, setBlockerViewFilter] = useState<BlockerViewFilter>('active');
  const [clientFilter, setClientFilter] = useState<ClientFilter>('all');

  const usersById = useMemo(() => {
    const map = new Map<string, User>();
    for (const user of users) map.set(user.user_id, user);
    return map;
  }, [users]);

  function formatOwnerName(ownerUserId?: string | null, fallback = 'unassigned') {
    if (!ownerUserId) return fallback;
    return usersById.get(ownerUserId)?.name || ownerUserId;
  }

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
        || client.client_id.toLowerCase().includes(lookup)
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
          .map((step) => ({
            phaseId: phase.phase_instance_id,
            phaseName: phase.name,
            phaseStatus: phase.status,
            step,
          })),
      ),
    [orderedPhases],
  );

  const unassignedCount = useMemo(
    () => flattenedSteps.filter(({ step }) => !step.owner_user_id).length,
    [flattenedSteps],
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

  const activeOnboardingCount = useMemo(
    () => clientRows.filter((row) => isActiveWorkStatus(row.latestInstance?.status || '')).length,
    [clientRows],
  );

  function revealPipelineSection() {
    window.requestAnimationFrame(() => {
      pipelineSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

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

  async function viewLatestPipeline(instance: OnboardingInstance) {
    await loadInstanceDetail(onboardingLookupValue(instance));
    revealPipelineSection();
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

    const detailResults = await Promise.allSettled(
      nextInstances.map((instance) =>
        apiRequest<OnboardingInstanceDetailResponse>({
          path: `/onboarding-instances/${encodeLookup(onboardingLookupValue(instance))}`,
          userId,
        })),
    );

    const pendingRows: StepApproval[] = [];
    const detailFailures = detailResults.filter((result) => result.status === 'rejected');

    const clientNameByID = new Map(nextClients.map((client) => [client.client_id, client.name]));

    for (const result of detailResults) {
      if (result.status !== 'fulfilled') continue;
      const detail = result.value.onboarding_instance;
      for (const phase of detail.phases || []) {
        for (const step of phase.steps || []) {
          if (normalizeStatus(step.status) !== 'submitted' || !step.requires_approval) continue;
          pendingRows.push({
            approval_id: step.step_instance_id,
            status: 'pending',
            submitted_at: undefined,
            assigned_approver_user_id: step.approver_user_id || null,
            client_id: detail.client_id,
            client_name: detail.client_name || clientNameByID.get(detail.client_id) || detail.client_id,
            instance_id: detail.instance_id,
            instance_name: instanceDisplayName(detail),
            phase_instance_id: phase.phase_instance_id,
            phase_name: phase.name,
            step_instance_id: step.step_instance_id,
            step_name: step.name,
            step_order: step.step_order,
            step_owner_user_id: step.owner_user_id || null,
          });
        }
      }
    }

    setPendingApprovals(pendingRows);
    if (detailFailures.length > 0) {
      const msg = normalizeErrorMessage((detailFailures[0] as PromiseRejectedResult).reason);
      setApprovalsError(`Some approvals could not be loaded: ${msg.description}`);
    } else {
      setApprovalsError(null);
    }

    if (nextInstances.length === 0) {
      setPendingApprovals([]);
      setApprovalsError(null);
    }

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
  }, [search, clientFilter]);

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

      if (selectedInstanceId) await loadInstanceDetail(selectedInstanceId, { silent: true });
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

      notify({
        kind: 'success',
        title: 'Task status updated',
        description: parts.length > 0 ? parts.join(', ') : undefined,
      });

      if (selectedInstanceId) await loadInstanceDetail(selectedInstanceId, { silent: true });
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
      if (selectedInstanceId) await loadInstanceDetail(selectedInstanceId, { silent: true });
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
      if (result.incomplete_tasks.length > 0) {
        parts.push(`${result.incomplete_tasks.length} task(s) were incomplete`);
      }

      notify({ kind: 'success', title: parts[0], description: parts.slice(1).join(', ') || undefined });
      if (selectedInstanceId) await loadInstanceDetail(selectedInstanceId, { silent: true });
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
      if (selectedInstanceId) await loadInstanceDetail(selectedInstanceId, { silent: true });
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
      if (selectedInstanceId) await loadInstanceDetail(selectedInstanceId, { silent: true });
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
      if (selectedInstanceId) await loadInstanceDetail(selectedInstanceId, { silent: true });
    } catch (error) {
      notifyApiError(error, 'Blocker closure');
    } finally {
      setPipelineLoading(false);
    }
  }

  async function updateApproval(approval: StepApproval, decision: "approve" | "reject") {
    const notes = optionalString(approvalNotes[approval.approval_id]);
    if (decision === 'reject' && !notes) {
      notify({ kind: 'info', title: 'Reason required', description: 'Please provide a rejection reason.' });
      return;
    }
    setUpdatingApprovalId(approval.approval_id);
    try {
      await apiRequest({
        path: '/step-instances/' + approval.step_instance_id + '/' + decision,
        method: "POST",
        userId,
        body: decision === 'reject' ? { reason: notes } : {},
      });
      notify({ kind: "success", title: decision === "approve" ? "Step approved" : "Step rejected" });
      setApprovalNotes((prev) => ({ ...prev, [approval.approval_id]: "" }));
      await load();
    } catch (error) {
      notifyApiError(error, decision === 'approve' ? 'Step approval' : 'Step rejection');
    } finally {
      setUpdatingApprovalId(null);
    }
  }

  if (loading) return <LoadingState label="Loading Medido Onboarding Manager workspace..." />;

  return (
    <section className="stack">
      <AdminPageIntro
        label="Role Workspace"
        title="Medido Onboarding Manager"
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
              <span>{activeOnboardingCount} with active/in progress onboarding work</span>
            </div>
            <div className="workspace-metric-chip">
              <span>onboarding instances</span>
              <strong>{instances.length}</strong>
              <span>{instanceLookupOptions.length === 0 ? 'no pipelines available' : 'live and historical snapshots'}</span>
            </div>
            <div className="workspace-metric-chip">
              <span>pending approvals</span>
              <strong>{pendingApprovals.length}</strong>
              <span>submitted steps awaiting decision</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section">
        <div className="inline-actions spread">
          <div>
            <h3>Pending Approvals Inbox</h3>
            <p className="workspace-section-copy">Review submitted steps and approve or reject with optional notes.</p>
          </div>
        </div>

        {approvalsError ? (
          <article className="card blocked">
            <h3>Approval inbox unavailable</h3>
            <p className="muted">{approvalsError}</p>
          </article>
        ) : null}

        {!approvalsError && pendingApprovals.length === 0 ? <EmptyState label="No pending approvals right now." /> : null}

        {!approvalsError && pendingApprovals.map((approval) => {
          const approvalOwnerLabel = formatOwnerName(approval.step_owner_user_id, '-');

          return (
            <div key={approval.approval_id} className="list-row">
              <div>
                <div className="inline-actions">
                  <p className="row-title">{approval.phase_name || "Phase"} · {approval.step_order || "-"}. {approval.step_name || approval.step_instance_id}</p>
                  <AdminStatusPill value={approval.status} />
                </div>
                <p className="muted">
                  client: {approval.client_name || approval.client_id || "-"} · onboarding: {approval.instance_name || approval.instance_id || "-"} · owner: {approvalOwnerLabel}
                </p>
                <p className="muted">
                  submitted: {approval.submitted_at ? formatDate(approval.submitted_at) : "-"} · assigned approver: {approval.assigned_approver_user_id || "-"}
                </p>
              </div>
              <div className="inline-actions" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
              {approval.client_id ? (
                <Link
                  className="button button-secondary"
                  href={`/onboarding-manager/clients/${approval.client_id}?instance=${approval.instance_id || ''}&step=${approval.step_instance_id}`}
                >
                  View Step
                </Link>
              ) : null}
              <CopyIdButton value={approval.step_instance_id} />
              <input
                className="search-input"
                placeholder="notes (optional)"
                value={approvalNotes[approval.approval_id] || ""}
                onChange={(event) =>
                  setApprovalNotes((prev) => ({
                    ...prev,
                    [approval.approval_id]: event.target.value,
                  }))
                }
              />
              <button className="button button-primary" type="button" disabled={updatingApprovalId === approval.approval_id} onClick={() => updateApproval(approval, "approve")}>
                Approve
              </button>
              <button className="button button-secondary" type="button" disabled={updatingApprovalId === approval.approval_id} onClick={() => updateApproval(approval, "reject")}>
                Reject
              </button>
              </div>
            </div>
          );
        })}
      </article>

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div>
            <h3>Client Onboarding Statuses</h3>
            <p className="workspace-section-copy">Cross-client status directory with quick access to the latest onboarding instance.</p>
          </div>
          <div className="inline-actions" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <label className="field">
              <span>Assignment filter</span>
              <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value as ClientFilter)}>
                <option value="all">All clients</option>
                <option value="unassigned_work">Unassigned task work</option>
                <option value="assigned_work">Fully assigned tasks</option>
              </select>
            </label>
            <input
              className="search-input"
              placeholder="Search client name, ID, or onboarding status"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>

        {visibleClientRows.length === 0 ? <EmptyState label="No clients found for the current filter." /> : null}

        {visibleClientRows.map(({ client, latestInstance, activeCount, totalInstances, unassignedSteps, totalSteps }) => (
          <div key={client.client_id} className="list-row">
            <div>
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
            </div>
            <div className="inline-actions">
              <CopyIdButton value={client.client_id} />
              {latestInstance ? (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => viewLatestPipeline(latestInstance)}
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

      <article ref={pipelineSectionRef} className="card workspace-section">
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
                      className="client-step-status-select"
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
                      <option value="completed" disabled={step.status === 'blocked'}>completed</option>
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
