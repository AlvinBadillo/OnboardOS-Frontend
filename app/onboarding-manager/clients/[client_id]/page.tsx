'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ChangeEvent, useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../../components/admin/admin-primitives';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import { EmptyState, LoadingState } from '../../../../components/ui/page-states';
import { apiBlobRequest, apiFormRequest, apiRequest, normalizeErrorMessage } from '../../../../lib/api';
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
  StepAttachment,
  StepBlocker,
  StepInstance,
  UpdateStepBlockerStatusPayload,
  UpdateStepStatusResponse,
  User,
} from '../../../../types';

type OwnerInputState = Record<string, { owner_user_id: string; reason: string }>;
type StatusInputState = Record<string, string>;
type NotesInputState = Record<string, string>;
type AttachmentState = Record<string, StepAttachment[]>;
type AttachmentLoadingState = Record<string, boolean>;
type BlockerFormState = Record<string, { title: string; description: string }>;
type BlockerActionFormState = Record<string, { status: string; resolution_notes: string; reason: string }>;
type BlockerViewFilter = 'active' | 'resolved' | 'all';
type StepMutationOptions = {
  reloadAfter?: boolean;
  showSuccessToast?: boolean;
  manageLoading?: boolean;
};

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

function formatStatusLabel(value?: string | null) {
  return (value || 'unknown').replace(/_/g, ' ');
}

function isResolvedStepStatus(value?: string | null) {
  const status = normalizeStatus(value);
  return status === 'completed' || status === 'skipped';
}

function onboardingLookupValue(instance: OnboardingInstance): string {
  return (instance.instance_id || instance.instance_name || instance.name || '').trim();
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function instanceDisplayName(instance?: Partial<OnboardingInstance> | null): string {
  if (!instance) return 'Onboarding Instance';
  return (
    (instance.name || instance.instance_name || instance.template_name || '').trim()
    || 'Onboarding Instance'
  );
}

function sortInstancesByStartDate(instances: OnboardingInstance[]) {
  return instances.slice().sort((left, right) => {
    const leftStamp = left.start_date ? Date.parse(left.start_date) : 0;
    const rightStamp = right.start_date ? Date.parse(right.start_date) : 0;
    return rightStamp - leftStamp;
  });
}

function summarizeInstancePhase(phase: PhaseInstance) {
  const totalSteps = phase.steps.length;
  const completedSteps = phase.steps.filter((step) => isResolvedStepStatus(step.status)).length;
  const blockedSteps = phase.steps.filter((step) => step.status === 'blocked').length;
  const activeSteps = phase.steps.filter((step) => step.status === 'in_progress').length;

  return {
    totalSteps,
    completedSteps,
    blockedSteps,
    activeSteps,
  };
}

function isAssignableOwnerForClient(user: User, clientId: string) {
  if (!user.is_active) return false;
  const roles = user.roles || [];
  return roles.some((role) => role === 'medido_onboarding_manager')
    || (
      (user.client_id || '').trim() === clientId
      && roles.some((role) => role === 'client_admin' || role === 'client_member')
    );
}

export default function OnboardingManagerClientDetailPage() {
  const { client_id } = useParams<{ client_id: string }>();
  const searchParams = useSearchParams();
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
  const [attachmentsByStep, setAttachmentsByStep] = useState<AttachmentState>({});
  const [attachmentLoading, setAttachmentLoading] = useState<AttachmentLoadingState>({});
  const [blockerForms, setBlockerForms] = useState<BlockerFormState>({});
  const [blockerActionForms, setBlockerActionForms] = useState<BlockerActionFormState>({});
  const [selectedPhaseInstanceId, setSelectedPhaseInstanceId] = useState<string | null>(null);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [ownerEditorOpen, setOwnerEditorOpen] = useState(false);
  const [ownerSearchQuery, setOwnerSearchQuery] = useState('');
  const [selectedStepForBlockersId, setSelectedStepForBlockersId] = useState<string | null>(null);
  const [blockerViewFilter, setBlockerViewFilter] = useState<BlockerViewFilter>('active');
  const [savingAllStepChanges, setSavingAllStepChanges] = useState(false);

  const usersByID = useMemo(() => {
    const map = new Map<string, User>();
    for (const user of users) map.set(user.user_id, user);
    return map;
  }, [users]);
  const requestedInstanceId = searchParams.get('instance')?.trim() || '';
  const requestedStepId = searchParams.get('step')?.trim() || '';
  const requestedView = searchParams.get('view')?.trim() || '';

  function formatOwnerName(ownerUserId?: string | null, fallback = 'unassigned') {
    if (!ownerUserId) return fallback;
    return usersByID.get(ownerUserId)?.name || 'assigned user';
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
  const currentClientOnboarding = useMemo(
    () => selectedInstance || orderedInstances.find((instance) => isActiveWorkStatus(instance.status)) || orderedInstances[0] || null,
    [orderedInstances, selectedInstance],
  );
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
  const selectedPhase = useMemo(
    () => orderedPhases.find((phase) => phase.phase_instance_id === selectedPhaseInstanceId) || orderedPhases[0] || null,
    [orderedPhases, selectedPhaseInstanceId],
  );
  const selectedPhaseSteps = useMemo(
    () => selectedPhase?.steps.slice().sort((a, b) => a.step_order - b.step_order) || [],
    [selectedPhase],
  );
  const selectedStep = useMemo(
    () => selectedPhaseSteps.find((step) => step.step_instance_id === selectedStepId) || selectedPhaseSteps[0] || null,
    [selectedPhaseSteps, selectedStepId],
  );
  const selectedStepIndex = useMemo(
    () => (selectedStep ? selectedPhaseSteps.findIndex((step) => step.step_instance_id === selectedStep.step_instance_id) : -1),
    [selectedPhaseSteps, selectedStep],
  );
  const previousStep = selectedStepIndex > 0 ? selectedPhaseSteps[selectedStepIndex - 1] : null;
  const nextStep = selectedStepIndex >= 0 && selectedStepIndex < selectedPhaseSteps.length - 1
    ? selectedPhaseSteps[selectedStepIndex + 1]
    : null;
  const selectedPhaseSummary = useMemo(
    () => (selectedPhase ? summarizeInstancePhase(selectedPhase) : null),
    [selectedPhase],
  );
  const activePipelinePhaseCount = useMemo(
    () => orderedPhases.filter((phase) => phase.status === 'in_progress' || phase.status === 'blocked').length,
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

  useEffect(() => {
    if (!orderedPhases.length) {
      setSelectedPhaseInstanceId(null);
      setSelectedStepId(null);
      return;
    }

    if (requestedStepId) {
      for (const phase of orderedPhases) {
        const matchedStep = phase.steps.find((step) => step.step_instance_id === requestedStepId);
        if (!matchedStep) continue;
        setSelectedPhaseInstanceId(phase.phase_instance_id);
        setSelectedStepId(matchedStep.step_instance_id);
        return;
      }
    }

    setSelectedPhaseInstanceId((current) => {
      if (current && orderedPhases.some((phase) => phase.phase_instance_id === current)) return current;
      const preferredPhase = orderedPhases.find((phase) => phase.status === 'in_progress' || phase.status === 'blocked')
        || orderedPhases.find((phase) => phase.status === 'active')
        || orderedPhases[0];
      return preferredPhase?.phase_instance_id || null;
    });
  }, [orderedPhases, requestedStepId]);

  useEffect(() => {
    if (!selectedPhaseSteps.length) {
      setSelectedStepId(null);
      return;
    }

    setSelectedStepId((current) => {
      if (current && selectedPhaseSteps.some((step) => step.step_instance_id === current)) return current;
      const preferredStep = selectedPhaseSteps.find((step) => step.status === 'in_progress' || step.status === 'blocked')
        || selectedPhaseSteps.find((step) => !isResolvedStepStatus(step.status))
        || selectedPhaseSteps[0];
      return preferredStep?.step_instance_id || null;
    });
  }, [selectedPhaseSteps]);

  useEffect(() => {
    setOwnerEditorOpen(false);
    setOwnerSearchQuery('');
  }, [selectedStepId]);

  useEffect(() => {
    if (requestedView !== 'pipeline' || loading || pipelineLoading || !selectedInstance) return;

    const scrollToWorkspace = () => {
      const target = document.getElementById('phase-workspace');
      if (!target) return;
      target.scrollIntoView({ block: 'start', behavior: 'auto' });
      window.scrollBy({ top: -24, behavior: 'auto' });
    };

    window.requestAnimationFrame(() => {
      scrollToWorkspace();
      window.requestAnimationFrame(scrollToWorkspace);
    });
    const timers = [100, 300, 600].map((delay) => window.setTimeout(scrollToWorkspace, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [requestedView, loading, pipelineLoading, selectedInstance, orderedPhases.length, selectedStepId]);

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
      await loadAttachmentsForPipeline(detail);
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
    const steps = detail.onboarding_instance.phases.flatMap((phase) => phase.steps);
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
      const nextUsers = usersRes.status === 'fulfilled'
        ? usersRes.value.filter((user) => isAssignableOwnerForClient(user, client_id))
        : [];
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
      const preferred = requestedInstanceId && availableIDs.has(requestedInstanceId)
        ? requestedInstanceId
        : availableIDs.has(selectedInstanceId)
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
  }, [userId, client_id, requestedInstanceId]);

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

  async function assignStepOwner(step: StepInstance, options?: StepMutationOptions) {
    const input = getOwnerInput(step);
    const ownerUserID = input.owner_user_id.trim();
    const manageLoading = options?.manageLoading ?? true;
    const reloadAfter = options?.reloadAfter ?? true;
    const showSuccessToast = options?.showSuccessToast ?? true;

    if (!ownerUserID) {
      notify({ kind: 'info', title: 'Owner required', description: 'Select a user before assigning this task.' });
      return false;
    }

    if (ownerUserID === (step.owner_user_id || '').trim() && !input.reason.trim()) {
      if (showSuccessToast) {
        notify({ kind: 'info', title: 'No change', description: 'Select a different owner or add a reason first.' });
      }
      return false;
    }

    const payload: AssignStepOwnerPayload = {
      owner_user_id: ownerUserID,
      reason: optionalString(input.reason),
    };

    if (manageLoading) setPipelineLoading(true);
    try {
      await apiRequest<StepInstance>({
        path: `/step-instances/${step.step_instance_id}/owner`,
        method: 'PATCH',
        userId,
        body: payload,
      });
      if (showSuccessToast) notify({ kind: 'success', title: 'Task owner assigned' });
      setOwnerInputs((prev) => ({
        ...prev,
        [step.step_instance_id]: {
          owner_user_id: ownerUserID,
          reason: '',
        },
      }));
      if (reloadAfter && selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
      return true;
    } catch (error) {
      notifyApiError(error, 'Owner assignment');
      return false;
    } finally {
      if (manageLoading) setPipelineLoading(false);
    }
  }

  async function updateStepStatus(step: StepInstance, options?: StepMutationOptions) {
    const newStatus = statusInputs[step.step_instance_id];
    const manageLoading = options?.manageLoading ?? true;
    const reloadAfter = options?.reloadAfter ?? true;
    const showSuccessToast = options?.showSuccessToast ?? true;
    if (!newStatus || newStatus === step.status) {
      if (showSuccessToast) notify({ kind: 'info', title: 'No change', description: 'Select a different status first.' });
      return false;
    }
    if (step.status === 'blocked' && newStatus === 'completed') {
      notify({ kind: 'info', title: 'Not allowed', description: 'Blocked tasks cannot be completed directly.' });
      return false;
    }
    const stepAttachments = attachmentsByStep[step.step_instance_id] || [];
    if (step.requires_attachment && ['completed', 'submitted'].includes(newStatus) && stepAttachments.length === 0) {
      notify({
        kind: 'info',
        title: 'Attachment required',
        description: 'Upload at least one valid attachment before completing or submitting this step.',
      });
      return false;
    }

    if (manageLoading) setPipelineLoading(true);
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
      if (showSuccessToast) {
        notify({ kind: 'success', title: 'Task status updated', description: parts.join(', ') || undefined });
      }
      if (reloadAfter && selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
      return true;
    } catch (error) {
      notifyApiError(error, 'Status update');
      return false;
    } finally {
      if (manageLoading) setPipelineLoading(false);
    }
  }

  async function updateStepNotes(step: StepInstance, options?: StepMutationOptions) {
    const notes = noteInputs[step.step_instance_id] ?? step.notes ?? '';
    const manageLoading = options?.manageLoading ?? true;
    const reloadAfter = options?.reloadAfter ?? true;
    const showSuccessToast = options?.showSuccessToast ?? true;

    if (notes === (step.notes ?? '')) {
      if (showSuccessToast) notify({ kind: 'info', title: 'No change', description: 'Add or update notes before saving.' });
      return false;
    }

    if (manageLoading) setPipelineLoading(true);
    try {
      await apiRequest<StepInstance>({
        path: `/step-instances/${step.step_instance_id}/notes`,
        method: 'PATCH',
        userId,
        body: { notes },
      });
      if (showSuccessToast) notify({ kind: 'success', title: 'Task notes saved' });
      if (reloadAfter && selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
      return true;
    } catch (error) {
      notifyApiError(error, 'Notes update');
      return false;
    } finally {
      if (manageLoading) setPipelineLoading(false);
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
      if (selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
    } catch (error) {
      notifyApiError(error, 'Attachment upload');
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
      notifyApiError(error, 'Attachment download');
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
      if (selectedInstanceId) await loadPipeline(selectedInstanceId, { silent: true });
    } catch (error) {
      notifyApiError(error, 'Attachment removal');
    } finally {
      setAttachmentLoading((prev) => ({ ...prev, [step.step_instance_id]: false }));
    }
  }

  async function saveAllStepChanges(step: StepInstance) {
    const nextStatus = statusInputs[step.step_instance_id];
    const ownerInput = getOwnerInput(step);
    const noteValue = noteInputs[step.step_instance_id] ?? step.notes ?? '';
    const hasStatusChange = Boolean(nextStatus && nextStatus !== step.status);
    const hasOwnerChange = ownerInput.owner_user_id.trim() !== (step.owner_user_id || '').trim()
      || Boolean(ownerInput.reason.trim());
    const hasNotesChange = noteValue !== (step.notes ?? '');

    if (!hasStatusChange && !hasOwnerChange && !hasNotesChange) {
      notify({ kind: 'info', title: 'No pending changes', description: 'There is nothing new to save for this step.' });
      return;
    }

    setSavingAllStepChanges(true);
    setPipelineLoading(true);
    try {
      let savedSomething = false;
      if (hasStatusChange) {
        savedSomething = (await updateStepStatus(step, {
          reloadAfter: false,
          showSuccessToast: false,
          manageLoading: false,
        })) || savedSomething;
      }
      if (hasOwnerChange) {
        savedSomething = (await assignStepOwner(step, {
          reloadAfter: false,
          showSuccessToast: false,
          manageLoading: false,
        })) || savedSomething;
      }
      if (hasNotesChange) {
        savedSomething = (await updateStepNotes(step, {
          reloadAfter: false,
          showSuccessToast: false,
          manageLoading: false,
        })) || savedSomething;
      }
      if (savedSomething && selectedInstanceId) {
        await loadPipeline(selectedInstanceId, { silent: true });
        notify({ kind: 'success', title: 'Step updated', description: 'All pending changes for this step were saved.' });
      }
    } finally {
      setPipelineLoading(false);
      setSavingAllStepChanges(false);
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

      notify({ kind: 'success', title: 'Onboarding started', description: `${template.name} is now active for this client.` });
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
            <h3>Client Onboarding Pipeline</h3>
            <p className="workspace-section-copy">Live onboarding status for this client, plus any earlier runs worth reviewing.</p>
          </div>
          {currentClientOnboarding && activeInstancesCount > 0 ? (
            <div className="pipeline-summary-card">
              <span>Current Onboarding</span>
              <strong>{currentClientOnboarding.template_name || instanceDisplayName(currentClientOnboarding)}</strong>
              <p>
                {currentClientOnboarding.start_date ? `Started ${formatDate(currentClientOnboarding.start_date)}` : 'Currently active'}
              </p>
            </div>
          ) : (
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
            </div>
          )}
        </div>

        {activeInstancesCount > 0 ? (
          <p className="workspace-note">This client already has an active onboarding, so starting a new one is locked until the current work is finished or removed.</p>
        ) : null}

        {orderedInstances.length === 0 ? <EmptyState label="No onboarding instances found for this client yet." /> : null}

        {instanceDetail?.progress ? (
          <div className="stats-grid">
            <div className="stat-card">
              <p>Tasks</p>
              <strong>{instanceDetail.progress.completed_tasks}/{instanceDetail.progress.total_tasks}</strong>
            </div>
            <div className="stat-card">
              <p>Phases</p>
              <strong>{instanceDetail.progress.completed_phases}/{instanceDetail.progress.total_phases}</strong>
            </div>
            <div className="stat-card">
              <p>Task Completion</p>
              <strong>{Math.round(instanceDetail.progress.task_completion_percent)}%</strong>
            </div>
            <div className="stat-card">
              <p>Overall</p>
              <strong>{instanceDetail.progress.is_complete ? 'Complete' : 'In Progress'}</strong>
            </div>
          </div>
        ) : null}

        {orderedInstances.length > 1 ? (
          <div className="pipeline-history">
            {orderedInstances.map((instance) => (
              <article key={instance.instance_id} className="pipeline-history-card">
                <div className="inline-actions">
                  <p className="row-title">{instance.template_name || instanceDisplayName(instance)}</p>
                  <AdminStatusPill value={instance.status} />
                </div>
                <p className="muted">
                  {instance.start_date ? `Started ${formatDate(instance.start_date)}` : 'Awaiting a start date'}
                </p>
              </article>
            ))}
          </div>
        ) : null}
      </article>

      <article id="phase-workspace" className="card workspace-section workspace-section-dark">
        {pipelineLoading ? <LoadingState label="Loading onboarding pipeline..." /> : null}
        {!pipelineLoading && !selectedInstance ? <EmptyState label="No onboarding instance is loaded for this client." /> : null}

        {!pipelineLoading && selectedInstance ? (
          <div className="manager-workspace-shell">
            {orderedPhases.length === 0 ? <EmptyState label="No phases found in this onboarding instance." /> : null}

            {orderedPhases.length > 0 ? (
              <>
                <div className="manager-workspace-header">
                  <div className="manager-workspace-intro">
                    <h3>Phase Workspace</h3>
                    <p className="workspace-section-copy">Pick a phase, review its steps, and work on one selected step at a time.</p>
                  </div>

                  <div className="manager-workspace-header-aside">
                    <div className="panel subtle onboarding-instance-summary">
                      <p className="row-title">{instanceDisplayName(selectedInstance)}</p>
                      <p className="muted">
                        {instanceDetail.progress.completed_tasks}/{instanceDetail.progress.total_tasks} tasks complete · {Math.round(instanceDetail.progress.task_completion_percent)}%
                      </p>
                    </div>

                    <div className="template-flow-overview manager-instance-overview">
                      <div className="template-flow-overview-pill">
                        <span>Instance</span>
                        <strong>{instanceDisplayName(selectedInstance)}</strong>
                      </div>
                      <div className="template-flow-overview-pill">
                        <span>Completion</span>
                        <strong>{instanceDetail?.progress ? Math.round(instanceDetail.progress.task_completion_percent) : 0}%</strong>
                      </div>
                      <div className="template-flow-overview-pill">
                        <span>Active Phases</span>
                        <strong>{activePipelinePhaseCount}</strong>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="manager-phase-workspace">
                  <aside className="manager-phase-rail">
                    <div className="manager-pane-heading">
                      <h4>Phases</h4>
                      <span>{orderedPhases.length}</span>
                    </div>

                    <div className="manager-phase-list">
                      {orderedPhases.map((phase) => {
                        const phaseSummary = summarizeInstancePhase(phase);
                        const completion = phaseSummary.totalSteps > 0
                          ? Math.round((phaseSummary.completedSteps / phaseSummary.totalSteps) * 100)
                          : 0;
                        const isSelected = selectedPhase?.phase_instance_id === phase.phase_instance_id;

                        return (
                          <button
                            key={phase.phase_instance_id}
                            type="button"
                            className={`manager-phase-card${isSelected ? ' is-selected' : ''}`}
                            onClick={() => setSelectedPhaseInstanceId(phase.phase_instance_id)}
                          >
                            <div className="manager-phase-card-top">
                              <span className="manager-phase-order">{String(phase.phase_order).padStart(2, '0')}</span>
                              <AdminStatusPill value={phase.status} />
                            </div>
                            <div className="manager-phase-card-copy">
                              <p className="manager-phase-kicker">Phase {phase.phase_order}</p>
                              <strong>{phase.name}</strong>
                              <p>
                                {phaseSummary.completedSteps}/{phaseSummary.totalSteps} steps complete
                                {phaseSummary.blockedSteps > 0 ? ` · ${phaseSummary.blockedSteps} blocked` : ''}
                              </p>
                            </div>
                            <div className="manager-phase-progress" aria-hidden="true">
                              <span style={{ width: `${completion}%` }} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </aside>

                  <div className="manager-phase-main">
                    {selectedPhase ? (
                      <>
                        <div className="manager-phase-main-header">
                          <div className="manager-pane-heading">
                            <h4>{selectedPhase.name}</h4>
                            <span>{selectedPhaseSteps.length} steps</span>
                          </div>
                          <div className="manager-phase-summary-pills">
                            <AdminStatusPill value={selectedPhase.status} />
                            {selectedPhaseSummary ? (
                              <span className="manager-phase-summary-text">
                                {selectedPhaseSummary.completedSteps}/{selectedPhaseSummary.totalSteps} resolved
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {selectedPhaseSteps.length === 0 ? <EmptyState label="No steps found in this phase." /> : null}

                        {selectedPhaseSteps.length > 0 ? (
                          <div className="manager-step-list">
                            <div className="manager-pane-heading">
                              <h4>Steps</h4>
                              <span>{selectedPhaseSteps.length}</span>
                            </div>

                            <div className="manager-step-list-grid">
                              {selectedPhaseSteps.map((step) => (
                                <button
                                  key={step.step_instance_id}
                                  type="button"
                                  className={`manager-step-list-item${selectedStep?.step_instance_id === step.step_instance_id ? ' is-selected' : ''}`}
                                  onClick={() => setSelectedStepId(step.step_instance_id)}
                                >
                                  <span className="manager-step-list-order">{selectedPhase.phase_order}.{step.step_order}</span>
                                  <div className="manager-step-list-copy">
                                    <strong>{step.name}</strong>
                                    <p>
                                      {formatStatusLabel(step.status)} · {formatOwnerName(step.owner_user_id)}
                                    </p>
                                  </div>
                                  <AdminStatusPill value={step.status} />
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </div>

                {selectedStep ? (() => {
                  const ownerInput = getOwnerInput(selectedStep);
                  const noteValue = noteInputs[selectedStep.step_instance_id] ?? selectedStep.notes ?? '';
                  const pendingStatus = statusInputs[selectedStep.step_instance_id];
                  const hasStatusChange = Boolean(pendingStatus && pendingStatus !== selectedStep.status);
                  const hasOwnerChange = ownerInput.owner_user_id.trim() !== (selectedStep.owner_user_id || '').trim()
                    || Boolean(ownerInput.reason.trim());
                  const hasNotesChange = noteValue !== (selectedStep.notes ?? '');
                  const hasPendingStepChanges = hasStatusChange || hasOwnerChange || hasNotesChange;
                  const stepBlockers = (selectedStep.blockers || [])
                    .filter((blocker) => blocker && blocker.blocker_id)
                    .sort((left, right) => {
                      const leftStamp = left.created_at ? Date.parse(left.created_at) : 0;
                      const rightStamp = right.created_at ? Date.parse(right.created_at) : 0;
                      return rightStamp - leftStamp;
                    });
                  const openBlockerCount = stepBlockers.filter(
                    (blocker) => !['resolved', 'closed'].includes((blocker.status || '').toLowerCase()),
                  ).length;
                  const stepAttachments = attachmentsByStep[selectedStep.step_instance_id] || [];
                  const isAttachmentBusy = Boolean(attachmentLoading[selectedStep.step_instance_id]);
                  const isAttachmentMissing = Boolean(selectedStep.requires_attachment && stepAttachments.length === 0);
                  const showPhaseStatusPill = Boolean(
                    selectedPhase && normalizeStatus(selectedPhase.status) !== normalizeStatus(selectedStep.status),
                  );
                  const filteredOwnerOptions = users
                    .filter((user) => isAssignableOwnerForClient(user, client_id))
                    .filter((user) => {
                      const query = ownerSearchQuery.trim().toLowerCase();
                      if (!query) return true;
                      return user.name.toLowerCase().includes(query) || user.email.toLowerCase().includes(query);
                    });

                  return (
                    <div className="manager-step-workspace">
                      <div className="manager-step-workspace-header">
                        <div className="manager-step-heading">
                          <p className="manager-step-phase-label">{selectedPhase?.name}</p>
                          <h4>{selectedPhase?.phase_order}.{selectedStep.step_order} {selectedStep.name}</h4>
                        </div>

                        <div className="manager-step-header-actions">
                          <div className="manager-step-nav" aria-label="Step navigation">
                            <button
                              className="button button-ghost manager-step-nav-button"
                              type="button"
                              onClick={() => previousStep && setSelectedStepId(previousStep.step_instance_id)}
                              disabled={!previousStep}
                            >
                              ← Previous
                            </button>
                            <span className="manager-step-nav-label">
                              Step {selectedStepIndex + 1} of {selectedPhaseSteps.length}
                            </span>
                            <button
                              className="button button-ghost manager-step-nav-button"
                              type="button"
                              onClick={() => nextStep && setSelectedStepId(nextStep.step_instance_id)}
                              disabled={!nextStep}
                            >
                              Next →
                            </button>
                          </div>

                          <div className="manager-step-statuses">
                            <AdminStatusPill value={selectedStep.status} />
                            {showPhaseStatusPill && selectedPhase ? <AdminStatusPill value={selectedPhase.status} /> : null}
                            {selectedStep.requires_attachment ? <AdminStatusPill value="attachment" /> : null}
                            {isAttachmentMissing ? <AdminStatusPill value="missing attachment" /> : null}
                            {openBlockerCount > 0 ? <AdminStatusPill value={`${openBlockerCount} open blockers`} /> : null}
                          </div>
                        </div>
                      </div>

                        <div className="manager-step-meta manager-step-meta-4">
                          <div className="manager-step-meta-item">
                            <span>Phase</span>
                            <strong>{selectedPhase?.name || 'Current phase'}</strong>
                          </div>
                        <div className="manager-step-meta-item">
                          <span>Owner</span>
                          <strong>{formatOwnerName(selectedStep.owner_user_id)}</strong>
                        </div>
                          <div className="manager-step-meta-item">
                            <span>Responsibility</span>
                            <strong>{selectedStep.responsibility ? formatStatusLabel(selectedStep.responsibility) : 'Not specified'}</strong>
                          </div>
                          <div className="manager-step-meta-item">
                            <span>Phase status</span>
                            <strong>{formatStatusLabel(selectedPhase?.status)}</strong>
                          </div>
                        </div>

                      <div className="manager-step-description">
                        <span>Instructions</span>
                        <p>{selectedStep.description || 'No step instructions were provided for this task yet.'}</p>
                      </div>

                      <div className="manager-step-control-grid">
                        <section className="manager-step-control-card manager-step-status-card">
                          <div className="manager-step-control-heading">
                            <h5>Step Status</h5>
                            <p>Update the current state of this step.</p>
                          </div>
                          <div className="manager-step-control-stack manager-step-status-stack">
                            <select
                              className="inline-select inline-select-wide"
                              value={statusInputs[selectedStep.step_instance_id] ?? selectedStep.status}
                              onChange={(event) =>
                                setStatusInputs((prev) => ({
                                  ...prev,
                                  [selectedStep.step_instance_id]: event.target.value,
                                }))
                              }
                            >
                              <option value="not_started">Not started</option>
                              <option value="in_progress">In progress</option>
                              {selectedStep.requires_approval ? <option value="submitted">Submitted</option> : null}
                              {!selectedStep.requires_approval ? (
                                <option value="completed" disabled={selectedStep.status === 'blocked'}>Completed</option>
                              ) : null}
                              <option value="skipped">Skipped</option>
                              <option value="blocked">Blocked</option>
                            </select>
                            <button
                              className="button button-secondary manager-step-status-button"
                              type="button"
                              onClick={() => updateStepStatus(selectedStep)}
                              disabled={
                                !statusInputs[selectedStep.step_instance_id]
                                || statusInputs[selectedStep.step_instance_id] === selectedStep.status
                              }
                            >
                              Update Status
                            </button>
                          </div>
                        </section>

                        <section className="manager-step-control-card">
                          <div className="manager-step-control-heading">
                            <h5>Ownership</h5>
                            <p>See who owns this step, then open the editor only when you need to change it.</p>
                          </div>
                          <div className="manager-step-control-stack">
                            <div className="manager-owner-summary">
                              <div className="manager-owner-summary-copy">
                                <span>Assigned to</span>
                                <strong>{formatOwnerName(selectedStep.owner_user_id)}</strong>
                              </div>
                              <button
                                className="button button-secondary manager-owner-toggle"
                                type="button"
                                onClick={() => setOwnerEditorOpen((current) => !current)}
                              >
                                {ownerEditorOpen ? 'Hide Owner Form' : 'Change Owner'}
                              </button>
                            </div>

                            {ownerEditorOpen ? (
                              <div className="manager-owner-editor">
                                <input
                                  className="search-input"
                                  placeholder="Search people by name or email"
                                  value={ownerSearchQuery}
                                  onChange={(event) => setOwnerSearchQuery(event.target.value)}
                                />
                                <div className="manager-owner-picker" role="listbox" aria-label="Available owners">
                                  {filteredOwnerOptions.length === 0 ? (
                                    <p className="manager-owner-picker-empty">No matching users found.</p>
                                  ) : (
                                    filteredOwnerOptions.map((user) => {
                                      const isSelectedOwner = ownerInput.owner_user_id === user.user_id;
                                      return (
                                        <button
                                          key={user.user_id}
                                          type="button"
                                          className={`manager-owner-option${isSelectedOwner ? ' is-selected' : ''}`}
                                          onClick={() => {
                                            const nextValue = user.user_id;
                                            setOwnerInputs((prev) => ({
                                              ...prev,
                                              [selectedStep.step_instance_id]: {
                                                ...ownerInput,
                                                owner_user_id: nextValue,
                                              },
                                            }));
                                          }}
                                        >
                                          <span className="manager-owner-option-name">{user.name}</span>
                                          <span className="manager-owner-option-email">{user.email}</span>
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                                <input
                                  className="search-input"
                                  placeholder="Reason for the assignment change (optional)"
                                  value={ownerInput.reason}
                                  onChange={(event) => {
                                    const nextValue = event.target.value;
                                    setOwnerInputs((prev) => ({
                                      ...prev,
                                      [selectedStep.step_instance_id]: {
                                        ...ownerInput,
                                        reason: nextValue,
                                      },
                                    }));
                                  }}
                                />
                                <button className="button button-secondary" type="button" onClick={() => assignStepOwner(selectedStep)}>
                                  Assign Owner
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </section>

                        <section className="manager-step-control-card manager-step-control-card-wide">
                          <div className="manager-step-actions-layout">
                            <div className="manager-step-control-heading">
                              <h5>Actions</h5>
                              <p>Use these when you need to manage blockers or finish the current phase.</p>
                            </div>
                            <div className="manager-step-action-row">
                              <button
                                className="button button-secondary"
                                type="button"
                                onClick={() => setSelectedStepForBlockersId(selectedStep.step_instance_id)}
                              >
                                View Blockers ({stepBlockers.length})
                              </button>
                              {selectedPhase ? (
                                <>
                                  <button className="button button-secondary" type="button" onClick={() => completePhase(selectedPhase, false)}>
                                    Complete Phase
                                  </button>
                                  <button className="button button-ghost" type="button" onClick={() => completePhase(selectedPhase, true)}>
                                    Override Complete
                                  </button>
                                </>
                              ) : null}
                              <span className="manager-step-helper-text">
                                {openBlockerCount > 0 ? `${openBlockerCount} active blocker${openBlockerCount === 1 ? '' : 's'}` : 'No active blockers'}
                              </span>
                            </div>
                          </div>
                        </section>

                        {selectedStep.requires_attachment ? (
                          <section className="manager-step-control-card manager-step-control-card-wide">
                            <div className="manager-step-attachment-header">
                              <div className="manager-step-control-heading">
                                <h5>Attachments ({stepAttachments.length})</h5>
                                <p>Upload supporting evidence before completing or submitting this task.</p>
                              </div>
                              <label className="button button-secondary manager-step-upload-button">
                                {isAttachmentBusy ? 'Uploading...' : 'Upload Attachment'}
                                <input
                                  type="file"
                                  accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.json,.zip,application/pdf,image/png,image/jpeg,text/plain,text/csv,application/json,application/zip"
                                  style={{ display: 'none' }}
                                  disabled={isAttachmentBusy}
                                  onChange={(event) => uploadStepAttachment(selectedStep, event)}
                                />
                              </label>
                            </div>
                            {isAttachmentMissing ? (
                              <p className="workspace-note">Required attachment missing. Upload a supported file before completing this step.</p>
                            ) : null}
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
                                        {attachment.uploader_user_id ? ' · uploaded by team member' : ''}
                                      </p>
                                    </div>
                                    <div className="inline-actions">
                                      <button className="button button-secondary" type="button" onClick={() => downloadStepAttachment(attachment)}>
                                        Download
                                      </button>
                                      <button
                                        className="button button-ghost"
                                        type="button"
                                        onClick={() => deleteStepAttachment(selectedStep, attachment)}
                                        disabled={isAttachmentBusy}
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </section>
                        ) : null}

                        <section className="manager-step-control-card manager-step-control-card-wide">
                          <div className="manager-step-control-heading">
                            <h5>Notes</h5>
                            <p>Keep a short handoff or progress note for the next person reviewing this work.</p>
                          </div>
                          <div className="manager-step-control-stack">
                            <textarea
                              className="search-input manager-step-notes"
                              rows={4}
                              value={noteValue}
                              onChange={(event) =>
                                setNoteInputs((prev) => ({
                                  ...prev,
                                  [selectedStep.step_instance_id]: event.target.value,
                                }))
                              }
                              placeholder="Add a clear progress update, blocker context, or handoff detail."
                            />
                            <div className="manager-step-notes-footer">
                              {selectedStep.notes ? <p className="muted">A saved note already exists for this step.</p> : <p className="muted">No saved notes yet.</p>}
                              <button
                                className="button button-secondary"
                                type="button"
                                onClick={() => updateStepNotes(selectedStep)}
                                disabled={noteValue === (selectedStep.notes || '')}
                              >
                                Save Notes
                              </button>
                            </div>
                          </div>
                        </section>
                      </div>

                      <div className="manager-step-save-all">
                        <div className="manager-step-save-all-copy">
                          <strong>Save all changes</strong>
                          <p>Apply every pending edit for this step in one update.</p>
                        </div>
                        <button
                          className="button button-primary"
                          type="button"
                          onClick={() => saveAllStepChanges(selectedStep)}
                          disabled={!hasPendingStepChanges || savingAllStepChanges}
                        >
                          {savingAllStepChanges ? 'Saving...' : 'Save All Changes'}
                        </button>
                      </div>
                    </div>
                  );
                })() : (
                  <EmptyState label="Choose a step to review its details and controls." />
                )}
              </>
            ) : null}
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
                      className="inline-select"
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
