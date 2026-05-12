'use client';

import Link from 'next/link';
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../admin/admin-primitives';
import { useDevUser } from '../providers/dev-user-context';
import { useToast } from '../providers/toast-context';
import CopyIdButton from '../ui/copy-id-button';
import Modal from '../ui/modal';
import { EmptyState, LoadingState } from '../ui/page-states';
import { apiBlobRequest, apiFormRequest, apiRequest, normalizeErrorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import {
  AssignStepOwnerPayload,
  Client,
  CloseStepBlockerPayload,
  CreateUserPayload,
  CreateStepBlockerPayload,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  PhaseInstance,
  StepAttachment,
  StepBlocker,
  StepInstance,
  UpdateStepBlockerStatusPayload,
  UpdateStepStatusResponse,
  User,
} from '../../types';

type StatusInputState = Record<string, string>;
type NotesInputState = Record<string, string>;
type OwnerInputState = Record<string, { owner_user_id: string; reason: string }>;
type BlockerFormState = Record<string, { title: string; description: string }>;
type BlockerActionFormState = Record<string, { status: string; resolution_notes: string; reason: string }>;
type AttachmentState = Record<string, StepAttachment[]>;
type AttachmentLoadingState = Record<string, boolean>;
type BlockerViewFilter = 'active' | 'resolved' | 'all';
type ClientMemberForm = {
  name: string;
  email: string;
  password: string;
  is_active: boolean;
};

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
  const namedValue = (instance.name || instance.instance_name || '').trim();
  return namedValue || 'Onboarding Instance';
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
  return ['not_started', 'in_progress', 'submitted', 'completed'].includes(value);
}

function optionalString(value?: string): string | undefined {
  const trimmed = (value || '').trim();
  return trimmed || undefined;
}

const defaultClientMemberForm: ClientMemberForm = {
  name: '',
  email: '',
  password: '',
  is_active: true,
};

function formatFileSize(bytes?: number) {
  if (!bytes || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
  return `${Math.round(bytes / (1024 * 102.4)) / 10} MB`;
}

export function ClientDashboard({
  clientId,
  canAssignClientMembers = false,
}: {
  clientId: string;
  canAssignClientMembers?: boolean;
}) {
  const { user, userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [client, setClient] = useState<Client | null>(null);
  const [clientInstances, setClientInstances] = useState<OnboardingInstance[]>([]);
  const [clientUsers, setClientUsers] = useState<User[]>([]);
  const [selectedInstanceId, setSelectedInstanceId] = useState('');
  const [onboardingDetail, setOnboardingDetail] = useState<OnboardingInstanceDetailResponse | null>(null);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [statusInputs, setStatusInputs] = useState<StatusInputState>({});
  const [noteInputs, setNoteInputs] = useState<NotesInputState>({});
  const [ownerInputs, setOwnerInputs] = useState<OwnerInputState>({});
  const [blockerForms, setBlockerForms] = useState<BlockerFormState>({});
  const [blockerActionForms, setBlockerActionForms] = useState<BlockerActionFormState>({});
  const [attachmentsByStep, setAttachmentsByStep] = useState<AttachmentState>({});
  const [attachmentLoading, setAttachmentLoading] = useState<AttachmentLoadingState>({});
  const [selectedPhaseInstanceId, setSelectedPhaseInstanceId] = useState<string | null>(null);
  const [selectedStepForBlockersId, setSelectedStepForBlockersId] = useState<string | null>(null);
  const [blockerViewFilter, setBlockerViewFilter] = useState<BlockerViewFilter>('active');
  const [createMemberOpen, setCreateMemberOpen] = useState(false);
  const [clientMemberForm, setClientMemberForm] = useState<ClientMemberForm>(defaultClientMemberForm);
  const [creatingClientMember, setCreatingClientMember] = useState(false);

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

  const assignableClientMembers = useMemo(
    () =>
      clientUsers.filter(
        (item) =>
          item.is_active &&
          (item.roles || []).includes('client_member') &&
          (item.client_id || '').trim() === clientId,
      ),
    [clientId, clientUsers],
  );

  const activeClientMemberCount = useMemo(
    () => assignableClientMembers.length,
    [assignableClientMembers],
  );

  const clientUsersById = useMemo(() => {
    const next = new Map<string, User>();
    for (const item of clientUsers) next.set(item.user_id, item);
    return next;
  }, [clientUsers]);

  const isClientMemberOnly = useMemo(() => {
    const roles = new Set(user?.roles || []);
    return roles.has('client_member') && !roles.has('client_admin') && !roles.has('medido_admin') && !roles.has('medido_onboarding_manager');
  }, [user?.roles]);

  function formatOwnerName(ownerUserId?: string | null, fallback = '-') {
    if (!ownerUserId) return fallback;
    return clientUsersById.get(ownerUserId)?.name || ownerUserId;
  }

  function canUpdateStepStatus(step: StepInstance) {
    if (!isClientMemberOnly) return true;
    return (step.owner_user_id || '').trim() === userId;
  }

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

  const loadClientUsersForClient = useCallback(async () => {
    if (!canAssignClientMembers) return [];
    const assignedClientUsers = await apiRequest<User[]>({
      path: '/users',
      userId,
      query: { client_id: clientId, limit: 200, offset: 0 },
    });
    setClientUsers(assignedClientUsers);
    return assignedClientUsers;
  }, [canAssignClientMembers, clientId, userId]);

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

  function getOwnerInput(step: StepInstance) {
    const currentOwnerID = step.owner_user_id || '';
    const currentOwnerIsClientMember = Boolean(
      currentOwnerID && assignableClientMembers.some((item) => item.user_id === currentOwnerID),
    );

    return ownerInputs[step.step_instance_id] || {
      owner_user_id: currentOwnerIsClientMember ? currentOwnerID : '',
      reason: '',
    };
  }

  async function loadAttachmentsForStep(stepInstanceID: string, options?: { silent?: boolean }) {
    setAttachmentLoading((prev) => ({ ...prev, [stepInstanceID]: true }));
    try {
      const items = await apiRequest<StepAttachment[]>({
        path: `/step-instances/${stepInstanceID}/attachments`,
        userId,
      });
      setAttachmentsByStep((prev) => ({ ...prev, [stepInstanceID]: items }));
      return items;
    } catch (error) {
      if (!options?.silent) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
      setAttachmentsByStep((prev) => ({ ...prev, [stepInstanceID]: [] }));
      return [];
    } finally {
      setAttachmentLoading((prev) => ({ ...prev, [stepInstanceID]: false }));
    }
  }

  async function loadAttachmentsForPipeline(detail: OnboardingInstanceDetailResponse) {
    const steps = detail.onboarding_instance.phases
      .flatMap((phase) => phase.steps)
      .filter((step) => Boolean(step.requires_attachment));

    if (steps.length === 0) {
      setAttachmentsByStep({});
      return;
    }

    const entries = await Promise.all(
      steps.map(async (step) => {
        const items = await loadAttachmentsForStep(step.step_instance_id, { silent: true });
        return [step.step_instance_id, items] as const;
      }),
    );

    setAttachmentsByStep(Object.fromEntries(entries));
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
      await loadAttachmentsForPipeline(detail);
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
      setAttachmentsByStep({});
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
          row = await apiRequest<Client>({ path: `/clients/${clientId}`, userId });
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

        let assignedClientUsers: User[] = [];
        if (canAssignClientMembers) {
          try {
            assignedClientUsers = await loadClientUsersForClient();
          } catch (error) {
            const msg = normalizeErrorMessage(error);
            notify({ kind: 'error', title: msg.title, description: msg.description });
          }
        }

        const fallbackClientFromInstance = instances.find((item) => item.client_id === clientId);
        const resolvedClient: Client | null = row || (fallbackClientFromInstance ? {
          client_id: clientId,
          name: fallbackClientFromInstance.client_name || `Client ${clientId.slice(0, 8)}`,
          status: 'active',
        } : null);

        setClient(resolvedClient);
        setClientUsers(assignedClientUsers);
        setSelectedPhaseInstanceId(null);

        const assignedInstances = instances.filter(
          (item) =>
            item.client_id === clientId ||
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
          setAttachmentsByStep({});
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
        setAttachmentsByStep({});
        setSelectedPhaseInstanceId(null);
        setClientUsers([]);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [canAssignClientMembers, clientId, userId, notify, loadClientUsersForClient]);

  async function createClientMember(event: FormEvent) {
    event.preventDefault();
    const name = clientMemberForm.name.trim();
    const email = clientMemberForm.email.trim();
    const password = clientMemberForm.password.trim();

    if (!name || !email) {
      notify({ kind: 'info', title: 'Missing fields', description: 'Name and email are required.' });
      return;
    }

    const payload: CreateUserPayload = {
      name,
      email,
      is_active: clientMemberForm.is_active,
      client_id: clientId,
      roles: ['client_member'],
    };
    if (password) payload.password = password;

    setCreatingClientMember(true);
    try {
      const created = await apiRequest<User>({
        path: '/users',
        method: 'POST',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Client Member created', description: `${created.name} (${created.email})` });
      setClientMemberForm(defaultClientMemberForm);
      setCreateMemberOpen(false);
      await loadClientUsersForClient();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setCreatingClientMember(false);
    }
  }

  async function assignStepOwner(step: StepInstance) {
    const form = getOwnerInput(step);
    const ownerUserID = form.owner_user_id.trim();

    if (!ownerUserID) {
      notify({ kind: 'info', title: 'Owner required', description: 'Select a Client Member before assigning.' });
      return;
    }

    if (!assignableClientMembers.some((item) => item.user_id === ownerUserID)) {
      notify({ kind: 'info', title: 'Client Member required', description: 'Choose an active Client Member from this client before assigning.' });
      return;
    }

    const payload: AssignStepOwnerPayload = {
      owner_user_id: ownerUserID,
      reason: optionalString(form.reason),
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
        [step.step_instance_id]: { owner_user_id: ownerUserID, reason: '' },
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

  async function uploadStepAttachment(step: StepInstance, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!step.requires_attachment) {
      notify({ kind: 'info', title: 'Attachment not required', description: 'Uploads are only available for steps that require an attachment.' });
      return;
    }

    const form = new FormData();
    form.append('file', file);

    setAttachmentLoading((prev) => ({ ...prev, [step.step_instance_id]: true }));
    try {
      await apiFormRequest<StepAttachment>({
        path: `/step-instances/${step.step_instance_id}/attachments`,
        method: 'POST',
        userId,
        body: form,
      });
      notify({ kind: 'success', title: 'Attachment uploaded', description: file.name });
      await loadAttachmentsForStep(step.step_instance_id, { silent: true });
      if (onboardingDetail) {
        await loadPipeline(onboardingLookupValue(onboardingDetail.onboarding_instance), { suppressMissingLookupNotice: true });
      }
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setAttachmentLoading((prev) => ({ ...prev, [step.step_instance_id]: false }));
    }
  }

  async function downloadStepAttachment(attachment: StepAttachment) {
    try {
      const blob = await apiBlobRequest({
        path: `/step-attachments/${attachment.attachment_id}`,
        userId,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.file_name || 'attachment';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function deleteStepAttachment(step: StepInstance, attachment: StepAttachment) {
    if (!window.confirm(`Remove attachment "${attachment.file_name}"?`)) return;

    setAttachmentLoading((prev) => ({ ...prev, [step.step_instance_id]: true }));
    try {
      await apiRequest<Record<string, never>>({
        path: `/step-attachments/${attachment.attachment_id}`,
        method: 'DELETE',
        userId,
      });
      notify({ kind: 'success', title: 'Attachment removed', description: attachment.file_name });
      await loadAttachmentsForStep(step.step_instance_id, { silent: true });
      if (onboardingDetail) {
        await loadPipeline(onboardingLookupValue(onboardingDetail.onboarding_instance), { suppressMissingLookupNotice: true });
      }
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setAttachmentLoading((prev) => ({ ...prev, [step.step_instance_id]: false }));
    }
  }

  async function updateStepStatus(step: StepInstance) {
    const newStatus = statusInputs[step.step_instance_id];
    if (!newStatus || newStatus === step.status) {
      notify({ kind: 'info', title: 'No change', description: 'Select a different status first.' });
      return;
    }

    if (!isActionableStepStatus(newStatus)) {
      notify({ kind: 'info', title: 'Status not allowed', description: 'Use not_started, in_progress, submitted, or completed.' });
      return;
    }

    if (step.status === 'blocked' && newStatus === 'completed') {
      notify({ kind: 'info', title: 'Blocked step', description: 'Resolve blockers before marking this step completed.' });
      return;
    }

    const stepAttachments = attachmentsByStep[step.step_instance_id] || [];
    if (step.requires_attachment && ['completed', 'submitted'].includes(newStatus) && stepAttachments.length === 0) {
      notify({
        kind: 'info',
        title: 'Attachment required',
        description: 'Upload at least one valid attachment before completing or submitting this step.',
      });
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

        {canAssignClientMembers ? (
          <article className="card workspace-section workspace-section-dark stack-sm">
            <div className="workspace-section-header">
              <div className="workspace-section-heading">
                <h3>Client Members</h3>
                <p className="workspace-section-copy">{clientUsers.length} users linked to this client · {activeClientMemberCount} active Client Members</p>
              </div>
              <button className="button button-primary" type="button" onClick={() => setCreateMemberOpen(true)}>
                New Client Member
              </button>
            </div>

            {clientUsers.length === 0 ? <EmptyState label="No client users found yet." /> : null}
            {clientUsers.map((item) => (
              <div key={item.user_id} className="list-row">
                <div>
                  <div className="inline-actions">
                    <p className="row-title">{item.name}</p>
                    <AdminStatusPill value={item.is_active ? 'active' : 'inactive'} />
                    {(item.roles || []).map((role) => <AdminStatusPill key={role} value={role} />)}
                  </div>
                  <p className="muted">{item.email}</p>
                </div>
                <CopyIdButton value={item.user_id} />
              </div>
            ))}
          </article>
        ) : null}

        <article className="card workspace-section stack-sm">
          <div className="workspace-section-header">
            <div className="workspace-section-heading">
              <h3>Onboarding Instance</h3>
              <p className="workspace-section-copy">
                {canAssignClientMembers
                  ? 'Switch between existing onboarding instances, then assign Client Members from the task workspace.'
                  : 'Switch between your existing onboarding instances and inspect live progress without admin-only controls.'}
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
                                        {step.responsibility} · {formatOwnerName(step.owner_user_id, 'Unassigned')}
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
                    {canAssignClientMembers
                      ? 'Update step status, assign Client Members to tasks, and report blockers.'
                      : 'Update step status, monitor owners, and report blockers.'}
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
                  </div>

                  {phase.description ? <p className="muted">{phase.description}</p> : null}
                  {phase.steps.length === 0 ? <EmptyState label="No steps in this phase." /> : null}

                  {phase.steps.map((step) => {
                    const stepBlockers = (step.blockers || [])
                      .slice()
                      .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
                    const openBlockerCount = stepBlockers.filter((item) => ['open', 'in_progress'].includes((item.status || '').toLowerCase())).length;
                    const selectedStatus = statusInputs[step.step_instance_id] ?? step.status;
                    const ownerInput = getOwnerInput(step);
                    const ownerLabel = formatOwnerName(step.owner_user_id);
                    const stepAttachments = attachmentsByStep[step.step_instance_id] || [];
                    const isAttachmentBusy = Boolean(attachmentLoading[step.step_instance_id]);
                    const isAttachmentMissing = Boolean(step.requires_attachment && stepAttachments.length === 0);
                    const noteValue = noteInputs[step.step_instance_id] ?? step.notes ?? '';

                    return (
                      <div key={step.step_instance_id} className="list-row">
                        <div>
                          <div className="inline-actions">
                            <p className="row-title">
                              {step.step_order}. {step.name}
                            </p>
                            <AdminStatusPill value={step.status} />
                            {step.requires_attachment ? <AdminStatusPill value="attachment" /> : null}
                            {isAttachmentMissing ? <AdminStatusPill value="missing attachment" /> : null}
                          </div>
                          <p className="muted">
                            status: {step.status} · responsibility: {step.responsibility} · owner: {ownerLabel}
                            {step.closed_at ? ` · completed: ${formatDate(step.closed_at)}` : null}
                          </p>
                          {step.description ? <p className="muted">Description: {step.description}</p> : null}
                          {step.notes ? <p className="muted">Notes: {step.notes}</p> : null}
                          {isAttachmentMissing ? (
                            <p className="muted">Required attachment missing. Upload a supported file before completing this step.</p>
                          ) : null}
                        </div>

                        <div className="inline-actions" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <select
                            className="client-step-status-select"
                            value={selectedStatus}
                            disabled={!canUpdateStepStatus(step)}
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
                          </select>
                          <button
                            className="button button-secondary"
                            type="button"
                            onClick={() => updateStepStatus(step)}
                            disabled={selectedStatus === step.status || !canUpdateStepStatus(step)}
                          >
                            Update Status
                          </button>
                          {canAssignClientMembers ? (
                            <>
                              <select
                                className="search-input"
                                style={{ minWidth: 210 }}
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
                                disabled={assignableClientMembers.length === 0}
                              >
                                <option value="">
                                  {assignableClientMembers.length === 0 ? 'No Client Members' : 'Select Client Member'}
                                </option>
                                {assignableClientMembers.map((item) => (
                                  <option key={item.user_id} value={item.user_id}>
                                    {item.name || item.email} ({item.email})
                                  </option>
                                ))}
                              </select>
                              <input
                                className="search-input"
                                style={{ minWidth: 190 }}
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
                              <button
                                className="button button-secondary"
                                type="button"
                                onClick={() => assignStepOwner(step)}
                                disabled={!ownerInput.owner_user_id.trim()}
                              >
                                Assign Owner
                              </button>
                            </>
                          ) : null}
                          <button
                            className="button button-secondary"
                            type="button"
                            onClick={() => setSelectedStepForBlockersId(step.step_instance_id)}
                          >
                            Blockers ({stepBlockers.length})
                          </button>
                          {openBlockerCount > 0 ? <span className="muted">active blockers: {openBlockerCount}</span> : null}
                        </div>
                        <div className="panel subtle stack-sm" style={{ marginTop: 8 }}>
                          <label className="field">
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
                          <div className="inline-actions">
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
                        {step.requires_attachment ? (
                          <div className="panel subtle stack-sm" style={{ marginTop: 8 }}>
                            <div className="inline-actions spread">
                              <div>
                                <p className="row-title">Attachments ({stepAttachments.length})</p>
                                <p className="muted">PDF, PNG, JPEG, text, CSV, JSON, or ZIP up to 10 MB.</p>
                              </div>
                              <label className="button button-secondary">
                                {isAttachmentBusy ? 'Uploading...' : 'Upload Attachment'}
                                <input
                                  type="file"
                                  accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.json,.zip,application/pdf,image/png,image/jpeg,text/plain,text/csv,application/json,application/zip"
                                  style={{ display: 'none' }}
                                  disabled={isAttachmentBusy}
                                  onChange={(event) => uploadStepAttachment(step, event)}
                                />
                              </label>
                            </div>
                            {stepAttachments.length === 0 ? (
                              <p className="muted">No attachments uploaded yet.</p>
                            ) : (
                              <div className="template-phase-step-list">
                                {stepAttachments.map((attachment) => (
                                  <div key={attachment.attachment_id} className="list-row template-phase-step-row">
                                    <div>
                                      <p className="template-phase-step-title">{attachment.file_name}</p>
                                      <p className="muted">
                                        {attachment.content_type} · {formatFileSize(attachment.file_size_bytes)}
                                        {attachment.created_at ? ` · uploaded ${formatDate(attachment.created_at)}` : ''}
                                        {attachment.uploader_user_id ? ` · by ${attachment.uploader_user_id}` : ''}
                                      </p>
                                    </div>
                                    <div className="inline-actions">
                                      <button className="button button-secondary" type="button" onClick={() => downloadStepAttachment(attachment)}>
                                        Download
                                      </button>
                                      <button
                                        className="button button-ghost"
                                        type="button"
                                        onClick={() => deleteStepAttachment(step, attachment)}
                                        disabled={isAttachmentBusy}
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : null}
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
                              {step.owner_user_id ? <span className="instance-flow-step-inline-meta">{formatOwnerName(step.owner_user_id)}</span> : null}
                            </div>
                            <p className="muted">
                              status: {step.status} · responsibility: {step.responsibility} · owner: {formatOwnerName(step.owner_user_id)}
                              {step.closed_at ? ` · completed: ${formatDate(step.closed_at)}` : null}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="inline-actions modal-actions">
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
                      {filteredStepBlockers.map((blocker: StepBlocker) => {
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
                              {blocker.resolution_notes ? (
                                <p className="muted">resolution notes: {blocker.resolution_notes}</p>
                              ) : null}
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
                                className="button button-secondary"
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
                      })}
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

        <Modal
          open={createMemberOpen}
          title="Create Client Member"
          description={`Add a Client Member to ${client.name}.`}
          onClose={() => {
            setCreateMemberOpen(false);
            setClientMemberForm(defaultClientMemberForm);
          }}
        >
          <form className="stack" onSubmit={createClientMember}>
            <div className="grid-2">
              <label className="field">
                <span>Name *</span>
                <input
                  required
                  value={clientMemberForm.name}
                  onChange={(event) => setClientMemberForm((prev) => ({ ...prev, name: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Email *</span>
                <input
                  required
                  type="email"
                  value={clientMemberForm.email}
                  onChange={(event) => setClientMemberForm((prev) => ({ ...prev, email: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Password</span>
                <input
                  type="password"
                  minLength={8}
                  value={clientMemberForm.password}
                  onChange={(event) => setClientMemberForm((prev) => ({ ...prev, password: event.target.value }))}
                  placeholder="Optional local login password"
                />
              </label>
              <label className="checkbox-inline modal-checkbox">
                <input
                  type="checkbox"
                  checked={clientMemberForm.is_active}
                  onChange={(event) => setClientMemberForm((prev) => ({ ...prev, is_active: event.target.checked }))}
                />
                Active user
              </label>
            </div>
            <div className="inline-actions modal-actions">
              <button className="button button-primary" type="submit" disabled={creatingClientMember}>
                {creatingClientMember ? 'Creating...' : 'Create Client Member'}
              </button>
            </div>
          </form>
        </Modal>
    </section>
  );
}
