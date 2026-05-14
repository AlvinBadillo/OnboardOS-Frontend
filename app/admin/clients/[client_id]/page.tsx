'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../../components/admin/admin-primitives';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import Modal from '../../../../components/ui/modal';
import { EmptyState, LoadingState } from '../../../../components/ui/page-states';
import { apiBlobRequest, apiFormRequest, apiRequest, normalizeErrorMessage } from '../../../../lib/api';
import { formatDate } from '../../../../lib/format';
import {
  ApiError,
  AssignStepOwnerPayload,
  CloseStepBlockerPayload,
  Client,
  CompletePhaseResponse,
  CreateClientPhasePayload,
  CreateClientStepPayload,
  CreateOnboardingInstancePayload,
  CreateStepBlockerPayload,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  OnboardingTemplate,
  StepBlocker,
  StepAttachment,
  PhaseInstance,
  StepInstance,
  UpdateClientPayload,
  UpdateClientPhasePayload,
  UpdateStepStatusResponse,
  UpdateStepBlockerStatusPayload,
  User,
} from '../../../../types';

type CreateClientPhaseFormState = {
  name: string;
  description: string;
  sequence_position: string;
  target_duration_days: string;
  internal_notes: string;
  initial_step_name: string;
  initial_step_description: string;
  initial_step_notes: string;
  initial_step_order: string;
  initial_step_status: string;
  initial_step_responsibility: string;
  initial_step_owner_user_id: string;
};

const defaultCreateClientPhaseForm: CreateClientPhaseFormState = {
  name: '',
  description: '',
  sequence_position: '',
  target_duration_days: '',
  internal_notes: '',
  initial_step_name: '',
  initial_step_description: '',
  initial_step_notes: '',
  initial_step_order: '',
  initial_step_status: '',
  initial_step_responsibility: '',
  initial_step_owner_user_id: '',
};

type StatusInputState = Record<string, string>;
type OwnerInputState = Record<string, { owner_user_id: string; reason: string }>;
type ClientStepFormState = Record<
  string,
  {
    name: string;
    description: string;
    notes: string;
    step_order: string;
    status: string;
    responsibility: string;
    owner_user_id: string;
  }
>;
type NotesInputState = Record<string, string>;
type BlockerFormState = Record<string, { title: string; description: string }>;
type BlockerActionFormState = Record<string, { status: string; resolution_notes: string; reason: string }>;
type AttachmentState = Record<string, StepAttachment[]>;
type AttachmentLoadingState = Record<string, boolean>;

type BlockerViewFilter = 'active' | 'resolved' | 'all';

type PipelineLoadOptions = {
  silent?: boolean;
  suppressMissingLookupNotice?: boolean;
};

type EditClientFormState = {
  name: string;
  business_email: string;
  primary_contact_name: string;
  primary_contact_email: string;
  phone_number: string;
  country_region: string;
  secondary_contact_name: string;
  secondary_contact_email: string;
  time_zone: string;
  billing_address: string;
  notes: string;
  status: 'draft' | 'active';
};

function encodeLookup(value: string): string {
  return encodeURIComponent(value.trim());
}

function templateLookupValue(template?: OnboardingTemplate): string {
  return (template?.template_id || template?.template_name || template?.name || '').trim();
}

function onboardingLookupValue(instance: OnboardingInstance): string {
  return (instance.instance_id || instance.instance_name || instance.name || '').trim();
}

function instanceDisplayName(instance?: Partial<OnboardingInstance> | null): string {
  if (!instance) return 'Onboarding Instance';
  const explicitName = (instance.name || instance.instance_name || '').trim();
  if (explicitName && !/^instance\s+[a-f0-9-]{6,}$/i.test(explicitName)) return explicitName;
  return 'Onboarding Run';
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

function normalizeStatus(value?: string | null) {
  return (value || 'unknown').toLowerCase();
}

function formatStatusLabel(value?: string | null) {
  return (value || 'unknown').replace(/_/g, ' ');
}

function isResolvedStepStatus(value?: string | null) {
  const status = normalizeStatus(value);
  return status === 'completed' || status === 'skipped';
}

function hasCurrentOnboardingInstance(instance?: OnboardingInstance | null): boolean {
  const status = (instance?.status || '').toLowerCase();
  return status === 'active' || status === 'not_started';
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isAdminAssignableOwnerForClient(user: User, clientId: string) {
  if (!user.is_active) return false;

  const roles = user.roles || [];
  const isClientUserForClient =
    (user.client_id || '').trim() === clientId &&
    roles.some((role) => role === 'client_admin' || role === 'client_member');
  const isOnboardingManager = roles.some((role) => role === 'medido_onboarding_manager');

  return isClientUserForClient || isOnboardingManager;
}

export default function ClientDetailPage() {
  const { client_id } = useParams<{ client_id: string }>();
  const searchParams = useSearchParams();
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [client, setClient] = useState<Client | null>(null);
  const [templates, setTemplates] = useState<OnboardingTemplate[]>([]);
  const [clientUsers, setClientUsers] = useState<User[]>([]);
  const [clientInstances, setClientInstances] = useState<OnboardingInstance[]>([]);
  const [selectedTemplateLookup, setSelectedTemplateLookup] = useState('');
  const [selectedInstanceId, setSelectedInstanceId] = useState('');
  const [onboardingDetail, setOnboardingDetail] = useState<OnboardingInstanceDetailResponse | null>(null);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [clientDetailsOpen, setClientDetailsOpen] = useState(false);
  const [createPhaseOpen, setCreatePhaseOpen] = useState(false);
  const [editClientOpen, setEditClientOpen] = useState(false);
  const [editClientSaving, setEditClientSaving] = useState(false);
  const [selectedPhaseInstanceId, setSelectedPhaseInstanceId] = useState<string | null>(null);
  const [createPhaseForm, setCreatePhaseForm] = useState<CreateClientPhaseFormState>(defaultCreateClientPhaseForm);
  const [ownerInputs, setOwnerInputs] = useState<OwnerInputState>({});
  const [statusInputs, setStatusInputs] = useState<StatusInputState>({});
  const [noteInputs, setNoteInputs] = useState<NotesInputState>({});
  const [clientStepForms, setClientStepForms] = useState<ClientStepFormState>({});
  const [editClientForm, setEditClientForm] = useState<EditClientFormState>({
    name: '',
    business_email: '',
    primary_contact_name: '',
    primary_contact_email: '',
    phone_number: '',
    country_region: 'PR',
    secondary_contact_name: '',
    secondary_contact_email: '',
    time_zone: '',
    billing_address: '',
    notes: '',
    status: 'draft',
  });
  const [blockerForms, setBlockerForms] = useState<BlockerFormState>({});
  const [blockerActionForms, setBlockerActionForms] = useState<BlockerActionFormState>({});
  const [selectedStepForBlockersId, setSelectedStepForBlockersId] = useState<string | null>(null);
  const [blockerViewFilter, setBlockerViewFilter] = useState<BlockerViewFilter>('active');
  const [attachmentsByStep, setAttachmentsByStep] = useState<AttachmentState>({});
  const [attachmentLoading, setAttachmentLoading] = useState<AttachmentLoadingState>({});
  const [focusedStepId, setFocusedStepId] = useState('');
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [ownerEditorOpen, setOwnerEditorOpen] = useState(false);
  const [ownerSearchQuery, setOwnerSearchQuery] = useState('');

  const publishedTemplates = useMemo(
    () => templates.filter((item) => (item.status || 'draft').toLowerCase() === 'published'),
    [templates],
  );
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
  const clientUsersById = useMemo(() => {
    const next = new Map<string, User>();
    for (const item of clientUsers) next.set(item.user_id, item);
    return next;
  }, [clientUsers]);

  function formatOwnerName(ownerUserId?: string | null, fallback = '-') {
    if (!ownerUserId) return fallback;
    return clientUsersById.get(ownerUserId)?.name || 'assigned user';
  }

  const selectedPhase = useMemo(
    () => orderedPipelinePhases.find((phase) => phase.phase_instance_id === selectedPhaseInstanceId) || orderedPipelinePhases[0] || null,
    [orderedPipelinePhases, selectedPhaseInstanceId],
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
  const currentOpenInstance = useMemo(
    () => clientInstances.find((item) => hasCurrentOnboardingInstance(item)) || null,
    [clientInstances],
  );
  const selectedInstance = useMemo(
    () => clientInstances.find((item) => item.instance_id === selectedInstanceId) || null,
    [clientInstances, selectedInstanceId],
  );
  const deletableInstance = selectedInstance || currentOpenInstance;
  function primeEditClientForm(nextClient: Client) {
    setEditClientForm({
      name: nextClient.name || '',
      business_email: nextClient.business_email || '',
      primary_contact_name: nextClient.primary_contact_name || '',
      primary_contact_email: nextClient.primary_contact_email || '',
      phone_number: nextClient.phone_number || '',
      country_region: nextClient.country_region || 'PR',
      secondary_contact_name: nextClient.secondary_contact_name || '',
      secondary_contact_email: nextClient.secondary_contact_email || '',
      time_zone: nextClient.time_zone || '',
      billing_address: nextClient.billing_address || '',
      notes: nextClient.notes || '',
      status: (nextClient.status || 'draft') === 'active' ? 'active' : 'draft',
    });
  }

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

  useEffect(() => {
    if (!orderedPipelinePhases.length) {
      setSelectedPhaseInstanceId(null);
      setSelectedStepId(null);
      return;
    }

    if (focusedStepId) {
      for (const phase of orderedPipelinePhases) {
        const matchedStep = phase.steps.find((step) => step.step_instance_id === focusedStepId);
        if (!matchedStep) continue;
        setSelectedPhaseInstanceId(phase.phase_instance_id);
        setSelectedStepId(matchedStep.step_instance_id);
        return;
      }
    }

    setSelectedPhaseInstanceId((current) => {
      if (current && orderedPipelinePhases.some((phase) => phase.phase_instance_id === current)) return current;
      const preferredPhase = orderedPipelinePhases.find((phase) => phase.status === 'in_progress' || phase.status === 'blocked')
        || orderedPipelinePhases.find((phase) => phase.status === 'active')
        || orderedPipelinePhases[0];
      return preferredPhase?.phase_instance_id || null;
    });
  }, [orderedPipelinePhases, focusedStepId]);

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
    if (!focusedStepId || !onboardingDetail) return;
    let attempts = 0;
    let handle = 0;

    function scrollWhenReady() {
      const target = document.getElementById(`step-${focusedStepId}`);
      if (target) {
        target.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        return;
      }

      attempts += 1;
      if (attempts < 20) {
        handle = window.setTimeout(scrollWhenReady, 100);
      }
    }

    handle = window.setTimeout(scrollWhenReady, 100);

    return () => window.clearTimeout(handle);
  }, [focusedStepId, onboardingDetail, attachmentsByStep]);

  useEffect(() => {
    const target = searchParams.get('step') || '';
    setFocusedStepId(target);
  }, [searchParams]);

  useEffect(() => {
    if (!focusedStepId) return;
    const clearHandle = window.setTimeout(() => {
      setFocusedStepId('');
    }, 8000);

    return () => window.clearTimeout(clearHandle);
  }, [focusedStepId]);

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
      setSelectedPhaseInstanceId(null);
    } finally {
      setPipelineLoading(false);
    }
  }

  async function createOnboardingInstance(template: OnboardingTemplate) {
    const requestByName: CreateOnboardingInstancePayload = {
      client_id,
      template_id: template.template_id,
      template_name: template.name,
      admin_override: false,
    };
    const requestById: CreateOnboardingInstancePayload = {
      client_id,
      template_id: template.template_id,
      admin_override: false,
    };

    const requests = template.template_id ? [requestByName, requestById] : [requestByName];
    let lastError: unknown;

    for (const payload of requests) {
      try {
        return await apiRequest<OnboardingInstance>({
          path: '/onboarding-instances',
          method: 'POST',
          userId,
          body: payload,
        });
      } catch (error) {
        lastError = error;
        if (!(error instanceof ApiError) || ![400, 404].includes(error.status)) {
          throw error;
        }
      }
    }

    throw lastError;
  }

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [row, availableTemplates, assignableUsers] = await Promise.all([
          apiRequest<Client>({ path: `/clients/${client_id}`, userId }),
          apiRequest<OnboardingTemplate[]>({
            path: '/onboarding-templates',
            userId,
            query: { limit: 200, offset: 0 },
          }),
          apiRequest<User[]>({
            path: '/users',
            userId,
            query: { limit: 200, offset: 0 },
          }),
        ]);
        let instances: OnboardingInstance[] = [];
        try {
          instances = await apiRequest<OnboardingInstance[]>({
            path: '/onboarding-instances',
            userId,
            query: { search: row.name, limit: 200, offset: 0 },
          });
        } catch {
          instances = [];
        }

        setClient(row);
        primeEditClientForm(row);
        setTemplates(availableTemplates);
        setClientUsers(assignableUsers.filter((item) => isAdminAssignableOwnerForClient(item, client_id)));
        setSelectedPhaseInstanceId(null);
        setSelectedTemplateLookup(
          (current) =>
            current ||
            templateLookupValue(
              availableTemplates.find((item) => (item.status || '').toLowerCase() === 'published')
              || availableTemplates[0],
            ),
        );

        const assignedInstances = instances.filter(
          (item) =>
            item.client_id === client_id ||
            (item.client_name || '').toLowerCase() === row.name.toLowerCase(),
        );
        setClientInstances(assignedInstances);
        const targetInstanceId = searchParams.get('instance') || '';
        const targetStepId = searchParams.get('step') || '';
        setFocusedStepId(targetStepId);
        if (assignedInstances.length > 0) {
          const preferred =
            assignedInstances.find((instance) => instance.instance_id === targetInstanceId)
            || assignedInstances[0];
          setSelectedInstanceId(preferred.instance_id);
          await loadPipeline(preferred.instance_id, { silent: true, suppressMissingLookupNotice: true });
        } else {
          setSelectedInstanceId('');
          setOnboardingDetail(null);
        }
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
        setClient(null);
        setTemplates([]);
        setClientUsers([]);
        setClientInstances([]);
        setSelectedInstanceId('');
        setOnboardingDetail(null);
        setSelectedPhaseInstanceId(null);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [client_id, userId, notify, searchParams]);

  function optionalString(value: string): string | undefined {
    const out = value.trim();
    return out ? out : undefined;
  }

  function optionalPositiveInt(value: string): number | undefined {
    const out = value.trim();
    if (!out) return undefined;
    const parsed = Number(out);
    if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
    return Math.floor(parsed);
  }

  function getClientStepForm(phaseInstanceID: string) {
    return clientStepForms[phaseInstanceID] || {
      name: '',
      description: '',
      notes: '',
      step_order: '',
      status: '',
      responsibility: '',
      owner_user_id: '',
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
    if (ageSeconds < 60) return String(ageSeconds) + 's';
    if (ageSeconds < 3600) return String(Math.floor(ageSeconds / 60)) + 'm';
    if (ageSeconds < 86400) return String(Math.floor(ageSeconds / 3600)) + 'h';
    return String(Math.floor(ageSeconds / 86400)) + 'd';
  }

  async function startOnboardingFromTemplate() {
    if (currentOpenInstance) {
      notify({
        kind: 'info',
        title: 'Current onboarding exists',
        description: 'Remove the client’s current onboarding instance before assigning a new template.',
      });
      return;
    }

    if (!selectedTemplateLookup) {
      notify({ kind: 'info', title: 'Template required', description: 'Choose a published template first.' });
      return;
    }

    const template = templates.find((item) => templateLookupValue(item) === selectedTemplateLookup);
    if (!template) {
      notify({ kind: 'error', title: 'Template not found', description: 'The selected template is no longer available.' });
      return;
    }

    setPipelineLoading(true);
    try {
      const created = await createOnboardingInstance(template);
      const createdLookup = onboardingLookupValue(created);

      notify({
        kind: 'success',
        title: 'Onboarding started',
        description: `Pipeline ${instanceDisplayName(created)} was created.`,
      });

      setClientInstances((prev) => [created, ...prev.filter((item) => item.instance_id !== created.instance_id)]);
      setSelectedInstanceId(created.instance_id);
      await loadPipeline(createdLookup || created.instance_id, { suppressMissingLookupNotice: true });
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
    }
  }

  async function deleteCurrentOnboardingInstance() {
    if (!client) return;

    const instance = deletableInstance;
    if (!instance) {
      notify({ kind: 'info', title: 'No onboarding instance selected', description: 'Load the current onboarding instance first.' });
      return;
    }

    const instanceLabel = instanceDisplayName(instance);
    const firstConfirm = window.confirm(
      `Delete "${instanceLabel}" for ${client.name}? This will remove the current pipeline from this client.`,
    );
    if (!firstConfirm) return;

    const secondConfirm = window.confirm(
      'This permanently deletes the onboarding run and all nested phases, steps, blockers, and related audit rows. This cannot be undone. Continue?',
    );
    if (!secondConfirm) return;

    const typedConfirmation = window.prompt(
      'Type DELETE to confirm permanent removal of this onboarding run.',
      '',
    );
    if (typedConfirmation !== 'DELETE') {
      notify({ kind: 'info', title: 'Deletion cancelled', description: 'Confirmation text did not match. No changes were made.' });
      return;
    }

    setPipelineLoading(true);
    try {
      await apiRequest({
        path: `/onboarding-instances/${encodeLookup(instance.instance_id)}`,
        method: 'DELETE',
        userId,
        body: { reason: `Deleted from client detail for ${client.client_id}` },
      });
      notify({
        kind: 'success',
        title: 'Onboarding instance removed',
        description: `${instanceLabel} and its nested phases and steps were deleted.`,
      });
      setClientInstances((prev) => prev.filter((item) => item.instance_id !== instance.instance_id));
      setSelectedInstanceId('');
      setSelectedPhaseInstanceId(null);
      setOnboardingDetail(null);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
    }
  }

  async function saveClientEdits(event: FormEvent) {
    event.preventDefault();
    if (!client) return;

    const payload: UpdateClientPayload = {
      name: editClientForm.name,
      business_email: editClientForm.business_email,
      primary_contact_name: editClientForm.primary_contact_name,
      primary_contact_email: editClientForm.primary_contact_email,
      phone_number: editClientForm.phone_number,
      country_region: editClientForm.country_region,
      secondary_contact_name: editClientForm.secondary_contact_name,
      secondary_contact_email: editClientForm.secondary_contact_email,
      time_zone: editClientForm.time_zone,
      billing_address: editClientForm.billing_address,
      notes: editClientForm.notes,
      status: editClientForm.status,
    };

    setEditClientSaving(true);
    try {
      const updated = await apiRequest<Client>({
        path: `/clients/${encodeLookup(client.client_id)}`,
        method: 'PATCH',
        userId,
        body: payload,
      });
      setClient(updated);
      primeEditClientForm(updated);
      setEditClientOpen(false);
      notify({ kind: 'success', title: 'Client updated', description: `${updated.name} was updated.` });
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setEditClientSaving(false);
    }
  }

  if (loading) return <LoadingState label="Loading client details..." />;

  if (!client) {
    return (
      <article className="card blocked">
        <h3>Client not found</h3>
        <p className="muted">Could not load client details.</p>
      </article>
    );
  }

  async function createClientPhase(event: FormEvent) {
    event.preventDefault();
    if (!onboardingDetail) {
      notify({ kind: 'info', title: 'No pipeline loaded', description: 'Load or create an onboarding pipeline first.' });
      return;
    }

    const payload: CreateClientPhasePayload = {
      name: createPhaseForm.name.trim(),
      description: optionalString(createPhaseForm.description),
      sequence_position: optionalPositiveInt(createPhaseForm.sequence_position),
      target_duration_days: optionalPositiveInt(createPhaseForm.target_duration_days),
      internal_notes: optionalString(createPhaseForm.internal_notes),
    };

    if (!payload.name) {
      notify({ kind: 'info', title: 'Phase name required', description: 'Name is required to create a client phase.' });
      return;
    }
    const initialStepName = createPhaseForm.initial_step_name.trim();
    if (!initialStepName) {
      notify({ kind: 'info', title: 'Initial step required', description: 'Add at least one step when creating a client phase.' });
      return;
    }

    setPipelineLoading(true);
    try {
      const instanceLookupValue = onboardingLookupValue(onboardingDetail.onboarding_instance);
      const createdPhase = await apiRequest<PhaseInstance>({
        path: `/onboarding-instances/${encodeLookup(instanceLookupValue)}/phases`,
        method: 'POST',
        userId,
        body: payload,
      });
      const initialStepPayload: CreateClientStepPayload = {
        name: initialStepName,
        description: optionalString(createPhaseForm.initial_step_description),
        notes: optionalString(createPhaseForm.initial_step_notes),
        step_order: optionalPositiveInt(createPhaseForm.initial_step_order),
        status: optionalString(createPhaseForm.initial_step_status),
        responsibility: optionalString(createPhaseForm.initial_step_responsibility),
        owner_user_id: optionalString(createPhaseForm.initial_step_owner_user_id),
      };
      await apiRequest<StepInstance>({
        path: `/phase-instances/${createdPhase.phase_instance_id}/steps`,
        method: 'POST',
        userId,
        body: initialStepPayload,
      });
      notify({ kind: 'success', title: 'Client phase created' });
      setCreatePhaseForm(defaultCreateClientPhaseForm);
      await loadPipeline(instanceLookupValue, { suppressMissingLookupNotice: true });
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
    }
  }

  async function createClientStep(phase: PhaseInstance) {
    if (!phase.is_client_specific) {
      notify({ kind: 'info', title: 'Client-specific phase required', description: 'Only client-specific phases support ad-hoc step creation.' });
      return;
    }

    const form = getClientStepForm(phase.phase_instance_id);
    const payload: CreateClientStepPayload = {
      name: form.name.trim(),
      description: optionalString(form.description),
      notes: optionalString(form.notes),
      step_order: optionalPositiveInt(form.step_order),
      status: optionalString(form.status),
      responsibility: optionalString(form.responsibility),
      owner_user_id: optionalString(form.owner_user_id),
    };

    if (!payload.name) {
      notify({ kind: 'info', title: 'Step name required', description: 'Provide a step name before creating.' });
      return;
    }

    setPipelineLoading(true);
    try {
      await apiRequest<StepInstance>({
        path: `/phase-instances/${phase.phase_instance_id}/steps`,
        method: 'POST',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Client step created' });
      setClientStepForms((prev) => ({
        ...prev,
        [phase.phase_instance_id]: {
          name: '',
          description: '',
          notes: '',
          step_order: '',
          status: '',
          responsibility: '',
          owner_user_id: '',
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

  async function moveClientPhase(phase: PhaseInstance, direction: -1 | 1) {
    if (!onboardingDetail) return;
    if (!phase.is_client_specific) {
      notify({ kind: 'info', title: 'Not supported', description: 'Only client-specific phases can be moved from this page.' });
      return;
    }
    if (phase.status === 'completed') {
      notify({ kind: 'info', title: 'Not allowed', description: 'Completed phases cannot be reordered.' });
      return;
    }

    const maxOrder = Math.max(...orderedPipelinePhases.map((item) => item.phase_order));
    if (direction < 0 && phase.phase_order <= 1) return;
    if (direction > 0 && phase.phase_order >= maxOrder) return;

    // Downward moves need +1 offset because original phase still occupies its slot until deleted.
    const targetSequencePosition = direction > 0 ? phase.phase_order + 2 : phase.phase_order - 1;

    setPipelineLoading(true);
    let createdPhase: PhaseInstance | null = null;
    try {
      const createPhasePayload: CreateClientPhasePayload = {
        name: phase.name,
        description: phase.description || undefined,
        sequence_position: targetSequencePosition,
        target_duration_days: phase.target_duration_days || undefined,
        internal_notes: phase.internal_notes || undefined,
      };
      createdPhase = await apiRequest<PhaseInstance>({
        path: `/onboarding-instances/${encodeLookup(onboardingLookupValue(onboardingDetail.onboarding_instance))}/phases`,
        method: 'POST',
        userId,
        body: createPhasePayload,
      });

      const orderedSteps = phase.steps.slice().sort((a, b) => a.step_order - b.step_order);
      for (const step of orderedSteps) {
        const stepPayload: CreateClientStepPayload = {
          name: step.name,
          description: step.description || undefined,
          notes: step.notes || undefined,
          step_order: step.step_order,
          status: step.status,
          responsibility: step.responsibility,
          owner_user_id: step.owner_user_id || undefined,
        };
        await apiRequest<StepInstance>({
          path: `/phase-instances/${createdPhase.phase_instance_id}/steps`,
          method: 'POST',
          userId,
          body: stepPayload,
        });
      }

      await apiRequest<{ status: string }>({
        path: `/phase-instances/${phase.phase_instance_id}/client`,
        method: 'DELETE',
        userId,
        body: {},
      });

      notify({ kind: 'success', title: 'Phase order updated' });
      await loadPipeline(onboardingLookupValue(onboardingDetail.onboarding_instance), { suppressMissingLookupNotice: true });
    } catch (error) {
      if (createdPhase) {
        try {
          await apiRequest<{ status: string }>({
            path: `/phase-instances/${createdPhase.phase_instance_id}/client`,
            method: 'DELETE',
            userId,
            body: {},
          });
        } catch {
          // Best effort rollback only.
        }
      }
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
    }
  }

  async function updateClientPhase(phase: PhaseInstance) {
    const nextName = window.prompt('Phase name', phase.name) ?? '';
    const name = nextName.trim();
    if (!name) return;

    const nextDescription = window.prompt('Description (optional)', phase.description || '') ?? '';
    const nextDurationRaw = window.prompt(
      'Target duration days (optional)',
      phase.target_duration_days ? String(phase.target_duration_days) : '',
    ) ?? '';
    const nextNotes = window.prompt('Internal notes (optional)', phase.internal_notes || '') ?? '';

    const payload: UpdateClientPhasePayload = {
      name,
      description: optionalString(nextDescription),
      target_duration_days: optionalPositiveInt(nextDurationRaw),
      internal_notes: optionalString(nextNotes),
    };

    setPipelineLoading(true);
    try {
      await apiRequest<PhaseInstance>({
        path: `/phase-instances/${phase.phase_instance_id}/client`,
        method: 'PATCH',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Client phase updated' });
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

  async function deleteClientPhase(phase: PhaseInstance) {
    if (!window.confirm('Delete this client-specific phase?')) return;

    const reason = window.prompt('Reason (optional)', '') ?? '';
    setPipelineLoading(true);
    try {
      await apiRequest<{ status: string }>({
        path: `/phase-instances/${phase.phase_instance_id}/client`,
        method: 'DELETE',
        userId,
        body: { reason: optionalString(reason) },
      });
      notify({ kind: 'success', title: 'Client phase deleted' });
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
    } else {
      if (!window.confirm(`Complete phase "${phase.name}"?`)) return;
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

  async function updateStepStatus(step: StepInstance) {
    const newStatus = statusInputs[step.step_instance_id];
    if (!newStatus || newStatus === step.status) {
      notify({ kind: 'info', title: 'No change', description: 'Select a different status first.' });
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

  async function assignStepOwner(step: StepInstance) {
    const form = ownerInputs[step.step_instance_id] || { owner_user_id: step.owner_user_id || '', reason: '' };
    const ownerUserID = form.owner_user_id.trim();
    if (!ownerUserID) {
      notify({ kind: 'info', title: 'Owner required', description: 'Select a client user first.' });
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

  return (
    <section className="stack">
      <AdminPageIntro
        label="Client Detail"
        title={client.name}
        description={`Status: ${client.status}`}
        actions={(
          <>
            <button
              className="button button-ghost"
              type="button"
              onClick={() => {
                primeEditClientForm(client);
                setEditClientOpen(true);
              }}
            >
              Edit Client
            </button>
            <Link href={`/client/${client.client_id}`} className="button button-ghost">Client View</Link>
            <Link href="/admin/clients" className="button button-secondary">Back</Link>
          </>
        )}
        pulse
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>client status</span>
              <strong>{client.status}</strong>
              <span>Ready for Onboarding</span>
            </div>
            <div className="workspace-metric-chip">
              <span>published templates</span>
              <strong>{publishedTemplates.length}</strong>
              <span>available to start a pipeline for this client</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section stack-sm">
        <div className="workspace-section-header">
          <div className="workspace-section-heading">
            <h3>Client Details</h3>
            <p className="workspace-section-copy">Private client contact and account information.</p>
          </div>
          <button
            className="button button-secondary"
            type="button"
            aria-expanded={clientDetailsOpen}
            aria-controls="admin-client-details"
            onClick={() => setClientDetailsOpen((current) => !current)}
          >
            {clientDetailsOpen ? 'Hide Details' : 'Show Details'}
          </button>
        </div>
        {clientDetailsOpen ? (
          <div id="admin-client-details" className="workspace-detail-grid">
            <p><strong>Business Email:</strong> {client.business_email || '-'}</p>
            <p><strong>Primary Contact:</strong> {client.primary_contact_name || '-'}</p>
            <p><strong>Primary Contact Email:</strong> {client.primary_contact_email || '-'}</p>
            <p><strong>Phone:</strong> {client.phone_number || '-'}</p>
            <p><strong>Country / Region:</strong> {client.country_region || '-'}</p>
            <p><strong>Time Zone:</strong> {client.time_zone || '-'}</p>
            <p><strong>Billing Address:</strong> {client.billing_address || '-'}</p>
            <p><strong>Notes:</strong> {client.notes || '-'}</p>
            <p><strong>Created:</strong> {formatDate(client.created_at)}</p>
            <p><strong>Updated:</strong> {formatDate(client.updated_at)}</p>
          </div>
        ) : null}
      </article>

      <article className="card workspace-section stack-sm">
        <div className="workspace-section-header">
          <div className="workspace-section-heading">
            <h3>Start / Load Onboarding</h3>
            <p className="workspace-section-copy">
              Assign a published template to create a pipeline, or switch between this client&apos;s existing onboarding instances.
            </p>
          </div>
        </div>
        {publishedTemplates.length === 0 ? (
          <p className="muted">No published templates found. Create a template with status `published` first.</p>
        ) : null}
        <div className="grid-2">
          <label className="field">
            <span>Published template</span>
            <select
              value={selectedTemplateLookup}
              onChange={(event) => setSelectedTemplateLookup(event.target.value)}
            >
              <option value="">Select a template</option>
              {templates.map((item) => {
                const status = (item.status || 'draft').toLowerCase();
                const isPublished = status === 'published';
                const lookup = templateLookupValue(item);
                return (
                  <option key={lookup} value={lookup} disabled={!isPublished}>
                    {item.name} v{item.version} · {(item.category || 'general')} · {status}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="field">
            <span>Existing onboarding</span>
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
        </div>

        <p className="workspace-note instance-selection-note">
          {onboardingDetail
            ? 'Select another instance above to switch the live flow.'
            : clientInstances.length > 0
              ? 'Select one of this client’s existing instances to inspect the live onboarding flow.'
              : 'Once onboarding starts for this client, its instance will appear here automatically.'}
        </p>

        {currentOpenInstance ? (
          <p className="workspace-note instance-selection-note">
            This client currently has a live onboarding instance. Remove that instance before assigning a new template.
          </p>
        ) : null}

        <div className="inline-actions">
          <button
            className="button button-primary"
            type="button"
            onClick={startOnboardingFromTemplate}
            disabled={Boolean(currentOpenInstance) || pipelineLoading}
            title={currentOpenInstance ? 'Client already has a current onboarding instance. Remove it before starting another.' : ''}
          >
            Start Onboarding From Template
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={deleteCurrentOnboardingInstance}
            disabled={!deletableInstance || pipelineLoading}
            title={!deletableInstance ? 'No onboarding instance selected.' : 'Delete the currently selected onboarding instance and all of its nested data.'}
          >
            Remove Current Onboarding
          </button>
          {onboardingDetail ? (
            <Link href="#instance-workspace" className="button button-secondary">
              Jump to Onboarding
            </Link>
          ) : null}
        </div>
      </article>

      {pipelineLoading ? <LoadingState label="Loading onboarding pipeline..." /> : null}

      <Modal
        open={editClientOpen}
        title="Edit Client"
        description="Update the client record, including whether it should be marked as draft or active."
        onClose={() => {
          setEditClientOpen(false);
          if (client) primeEditClientForm(client);
        }}
      >
        <form className="stack" onSubmit={saveClientEdits}>
          <div className="grid-2">
            <label className="field"><span>Name *</span><input required value={editClientForm.name} onChange={(event) => setEditClientForm((prev) => ({ ...prev, name: event.target.value }))} /></label>
            <label className="field"><span>Business Email *</span><input required type="email" value={editClientForm.business_email} onChange={(event) => setEditClientForm((prev) => ({ ...prev, business_email: event.target.value }))} /></label>
            <label className="field"><span>Primary Contact Name *</span><input required value={editClientForm.primary_contact_name} onChange={(event) => setEditClientForm((prev) => ({ ...prev, primary_contact_name: event.target.value }))} /></label>
            <label className="field"><span>Primary Contact Email *</span><input required type="email" value={editClientForm.primary_contact_email} onChange={(event) => setEditClientForm((prev) => ({ ...prev, primary_contact_email: event.target.value }))} /></label>
            <label className="field"><span>Phone Number *</span><input required value={editClientForm.phone_number} onChange={(event) => setEditClientForm((prev) => ({ ...prev, phone_number: event.target.value }))} /></label>
            <label className="field"><span>Country / Region *</span><input required value={editClientForm.country_region} onChange={(event) => setEditClientForm((prev) => ({ ...prev, country_region: event.target.value }))} /></label>
            <label className="field">
              <span>Status</span>
              <select value={editClientForm.status} onChange={(event) => setEditClientForm((prev) => ({ ...prev, status: event.target.value as 'draft' | 'active' }))}>
                <option value="draft">draft</option>
                <option value="active">active</option>
              </select>
            </label>
            <label className="field"><span>Time Zone</span><input value={editClientForm.time_zone} onChange={(event) => setEditClientForm((prev) => ({ ...prev, time_zone: event.target.value }))} /></label>
            <label className="field"><span>Secondary Contact Name</span><input value={editClientForm.secondary_contact_name} onChange={(event) => setEditClientForm((prev) => ({ ...prev, secondary_contact_name: event.target.value }))} /></label>
            <label className="field"><span>Secondary Contact Email</span><input type="email" value={editClientForm.secondary_contact_email} onChange={(event) => setEditClientForm((prev) => ({ ...prev, secondary_contact_email: event.target.value }))} /></label>
            <label className="field span-2"><span>Billing Address</span><input value={editClientForm.billing_address} onChange={(event) => setEditClientForm((prev) => ({ ...prev, billing_address: event.target.value }))} /></label>
            <label className="field span-2"><span>Notes</span><textarea rows={3} value={editClientForm.notes} onChange={(event) => setEditClientForm((prev) => ({ ...prev, notes: event.target.value }))} /></label>
          </div>
          <div className="inline-actions modal-actions">
            <button className="button button-primary" type="submit" disabled={editClientSaving}>
              {editClientSaving ? 'Saving...' : 'Save Client'}
            </button>
          </div>
        </form>
      </Modal>

      {onboardingDetail ? (
        <>
          <article className="card workspace-section workspace-section-dark">
            <div className="inline-actions spread">
              <div>
                <h3>Client Onboarding Pipeline</h3>
                <p className="workspace-section-copy">
                  Live onboarding status for this client, plus earlier runs worth reviewing.
                </p>
              </div>
              <div className="pipeline-summary-card">
                <span>Current Onboarding</span>
                <strong>{instanceDisplayName(onboardingDetail.onboarding_instance)}</strong>
                <p>
                  {onboardingDetail.onboarding_instance.start_date
                    ? `Started ${formatDate(onboardingDetail.onboarding_instance.start_date)}`
                    : `Status: ${onboardingDetail.onboarding_instance.status}`}
                </p>
              </div>
            </div>

            {currentOpenInstance ? (
              <p className="workspace-note">
                This client already has an active onboarding, so starting a new one is locked until the current work is finished or removed.
              </p>
            ) : null}

            <div className="stats-grid">
              <div className="stat-card">
                <p>Tasks</p>
                <strong>{onboardingDetail.progress.completed_tasks}/{onboardingDetail.progress.total_tasks}</strong>
              </div>
              <div className="stat-card">
                <p>Phases</p>
                <strong>{onboardingDetail.progress.completed_phases}/{onboardingDetail.progress.total_phases}</strong>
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

            {clientInstances.length > 1 ? (
              <div className="pipeline-history">
                {clientInstances.map((instance) => (
                  <button
                    key={instance.instance_id}
                    type="button"
                    className="pipeline-history-card"
                    onClick={() => loadPipeline(instance.instance_id, { suppressMissingLookupNotice: true })}
                  >
                    <div className="inline-actions">
                      <p className="row-title">{instanceDisplayName(instance)}</p>
                      <AdminStatusPill value={instance.status} />
                    </div>
                    <p className="muted">{instance.start_date ? `Started ${formatDate(instance.start_date)}` : 'Awaiting a start date'}</p>
                  </button>
                ))}
              </div>
            ) : null}
          </article>

          <article id="instance-workspace" className="card workspace-section workspace-section-dark">
            <div className="manager-workspace-shell">
              {orderedPipelinePhases.length === 0 ? <EmptyState label="No phases found for this pipeline." /> : (
                <>
                  <div className="manager-workspace-header">
                    <div className="manager-workspace-intro">
                      <h3>Phase Workspace</h3>
                      <p className="workspace-section-copy">Pick a phase, review its steps, and work on one selected step at a time.</p>
                    </div>

                    <div className="manager-workspace-header-aside">
                      <div className="panel subtle onboarding-instance-summary">
                        <p className="row-title">{instanceDisplayName(onboardingDetail.onboarding_instance)}</p>
                        <p className="muted">
                          {onboardingDetail.progress.completed_tasks}/{onboardingDetail.progress.total_tasks} tasks complete · {Math.round(onboardingDetail.progress.task_completion_percent)}%
                        </p>
                      </div>
                      <div className="template-flow-overview manager-instance-overview">
                        <div className="template-flow-overview-pill">
                          <span>Onboarding</span>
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
                  </div>

                  <div className="manager-phase-workspace">
                    <aside className="manager-phase-rail">
                      <div className="manager-pane-heading">
                        <h4>Phases</h4>
                        <span>{orderedPipelinePhases.length}</span>
                      </div>

                      <div className="manager-phase-list">
                        {orderedPipelinePhases.map((phase) => {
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
                              {selectedPhase.is_client_specific ? <AdminStatusPill value="client specific" /> : null}
                              {selectedPhaseSummary ? (
                                <span className="manager-phase-summary-text">
                                  {selectedPhaseSummary.completedSteps}/{selectedPhaseSummary.totalSteps} resolved
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <div className="inline-actions" style={{ marginBottom: 16 }}>
                            {(selectedPhase.status === 'in_progress' || selectedPhase.status === 'blocked')
                              && selectedPhase.steps.every((step) => isResolvedStepStatus(step.status)) ? (
                                <button className="button button-primary" type="button" onClick={() => completePhase(selectedPhase, false)}>
                                  Complete Phase
                                </button>
                              ) : null}
                            {selectedPhase.status === 'in_progress' || selectedPhase.status === 'blocked' ? (
                              <button className="button button-secondary" type="button" onClick={() => completePhase(selectedPhase, true)}>
                                Override Complete
                              </button>
                            ) : null}
                            {selectedPhase.is_client_specific ? (
                              <>
                                <button className="button button-ghost" type="button" onClick={() => moveClientPhase(selectedPhase, -1)} disabled={selectedPhase.status === 'completed' || selectedPhase.phase_order <= 1}>
                                  Up
                                </button>
                                <button className="button button-ghost" type="button" onClick={() => moveClientPhase(selectedPhase, 1)} disabled={selectedPhase.status === 'completed' || selectedPhase.phase_order >= orderedPipelinePhases.length}>
                                  Down
                                </button>
                                <button className="button button-ghost" type="button" onClick={() => updateClientPhase(selectedPhase)} disabled={selectedPhase.status === 'completed'}>
                                  Edit
                                </button>
                                <button className="button button-ghost" type="button" onClick={() => deleteClientPhase(selectedPhase)} disabled={selectedPhase.status === 'completed'}>
                                  Delete
                                </button>
                              </>
                            ) : null}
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
                                    id={`step-${step.step_instance_id}`}
                                    type="button"
                                    className={`manager-step-list-item${selectedStep?.step_instance_id === step.step_instance_id ? ' is-selected' : ''}`}
                                    style={focusedStepId === step.step_instance_id ? { outline: '2px solid var(--primary)', outlineOffset: 4 } : undefined}
                                    onClick={() => setSelectedStepId(step.step_instance_id)}
                                  >
                                    <span className="manager-step-list-order">{selectedPhase.phase_order}.{step.step_order}</span>
                                    <div className="manager-step-list-copy">
                                      <strong>{step.name}</strong>
                                      <p>{formatStatusLabel(step.status)} · {formatOwnerName(step.owner_user_id, 'Unassigned')}</p>
                                    </div>
                                    <AdminStatusPill value={step.status} />
                                  </button>
                                ))}
                              </div>
                            </div>
                          ) : null}

                          {selectedPhase.is_client_specific ? (
                            <div className="panel stack-sm" style={{ marginTop: 16 }}>
                              <p className="row-title">Add Client Step</p>
                              <div className="grid-2">
                                <label className="field">
                                  <span>Step name *</span>
                                  <input
                                    value={getClientStepForm(selectedPhase.phase_instance_id).name}
                                    onChange={(event) =>
                                      setClientStepForms((prev) => ({
                                        ...prev,
                                        [selectedPhase.phase_instance_id]: {
                                          ...getClientStepForm(selectedPhase.phase_instance_id),
                                          name: event.target.value,
                                        },
                                      }))
                                    }
                                  />
                                </label>
                                <label className="field">
                                  <span>Step order (optional)</span>
                                  <input
                                    type="number"
                                    min={1}
                                    value={getClientStepForm(selectedPhase.phase_instance_id).step_order}
                                    onChange={(event) =>
                                      setClientStepForms((prev) => ({
                                        ...prev,
                                        [selectedPhase.phase_instance_id]: {
                                          ...getClientStepForm(selectedPhase.phase_instance_id),
                                          step_order: event.target.value,
                                        },
                                      }))
                                    }
                                  />
                                </label>
                                <label className="field span-2">
                                  <span>Description</span>
                                  <textarea
                                    rows={3}
                                    value={getClientStepForm(selectedPhase.phase_instance_id).description}
                                    onChange={(event) =>
                                      setClientStepForms((prev) => ({
                                        ...prev,
                                        [selectedPhase.phase_instance_id]: {
                                          ...getClientStepForm(selectedPhase.phase_instance_id),
                                          description: event.target.value,
                                        },
                                      }))
                                    }
                                  />
                                </label>
                              </div>
                              <div className="inline-actions">
                                <button className="button button-secondary" type="button" onClick={() => createClientStep(selectedPhase)} disabled={selectedPhase.status === 'completed'}>
                                  Add Client Step
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>

                  {selectedStep ? (() => {
                    const stepInput = ownerInputs[selectedStep.step_instance_id] || { owner_user_id: selectedStep.owner_user_id || '', reason: '' };
                    const noteValue = noteInputs[selectedStep.step_instance_id] ?? selectedStep.notes ?? '';
                    const stepBlockers = (selectedStep.blockers || []).slice().sort((left, right) => (right.created_at || '').localeCompare(left.created_at || ''));
                    const openBlockerCount = stepBlockers.filter((blocker) => !['resolved', 'closed'].includes((blocker.status || '').toLowerCase())).length;
                    const stepAttachments = attachmentsByStep[selectedStep.step_instance_id] || [];
                    const isAttachmentBusy = Boolean(attachmentLoading[selectedStep.step_instance_id]);
                    const isAttachmentMissing = Boolean(selectedStep.requires_attachment && stepAttachments.length === 0);
                    const showPhaseStatusPill = Boolean(selectedPhase && normalizeStatus(selectedPhase.status) !== normalizeStatus(selectedStep.status));
                    const filteredOwnerOptions = clientUsers.filter((user) => {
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
                              <button className="button button-ghost manager-step-nav-button" type="button" onClick={() => previousStep && setSelectedStepId(previousStep.step_instance_id)} disabled={!previousStep}>
                                Previous
                              </button>
                              <span className="manager-step-nav-label">Step {selectedStepIndex + 1} of {selectedPhaseSteps.length}</span>
                              <button className="button button-ghost manager-step-nav-button" type="button" onClick={() => nextStep && setSelectedStepId(nextStep.step_instance_id)} disabled={!nextStep}>
                                Next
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
                            <strong>{formatOwnerName(selectedStep.owner_user_id, 'Unassigned')}</strong>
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
                                {!selectedStep.requires_approval ? <option value="completed" disabled={selectedStep.status === 'blocked'}>Completed</option> : null}
                                <option value="skipped">Skipped</option>
                                <option value="blocked">Blocked</option>
                              </select>
                              <button
                                className="button button-secondary manager-step-status-button"
                                type="button"
                                onClick={() => updateStepStatus(selectedStep)}
                                disabled={!statusInputs[selectedStep.step_instance_id] || statusInputs[selectedStep.step_instance_id] === selectedStep.status}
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
                                  <strong>{formatOwnerName(selectedStep.owner_user_id, 'Unassigned')}</strong>
                                </div>
                                <button className="button button-secondary manager-owner-toggle" type="button" onClick={() => setOwnerEditorOpen((current) => !current)}>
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
                                        const isSelectedOwner = stepInput.owner_user_id === user.user_id;
                                        return (
                                          <button
                                            key={user.user_id}
                                            type="button"
                                            className={`manager-owner-option${isSelectedOwner ? ' is-selected' : ''}`}
                                            onClick={() =>
                                              setOwnerInputs((prev) => ({
                                                ...prev,
                                                [selectedStep.step_instance_id]: {
                                                  ...stepInput,
                                                  owner_user_id: user.user_id,
                                                },
                                              }))
                                            }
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
                                    value={stepInput.reason}
                                    onChange={(event) =>
                                      setOwnerInputs((prev) => ({
                                        ...prev,
                                        [selectedStep.step_instance_id]: {
                                          ...stepInput,
                                          reason: event.target.value,
                                        },
                                      }))
                                    }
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
                                <button className="button button-secondary" type="button" onClick={() => setSelectedStepForBlockersId(selectedStep.step_instance_id)}>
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
                              {isAttachmentMissing ? <p className="workspace-note">Required attachment missing. Upload a supported file before completing this step.</p> : null}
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
                                        <button className="button button-ghost" type="button" onClick={() => deleteStepAttachment(selectedStep, attachment)} disabled={isAttachmentBusy}>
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
                                <button className="button button-secondary" type="button" onClick={() => updateStepNotes(selectedStep)} disabled={noteValue === (selectedStep.notes || '')}>
                                  Save Notes
                                </button>
                              </div>
                            </div>
                          </section>
                        </div>
                      </div>
                    );
                  })() : <EmptyState label="Choose a step to review its details and controls." />}
                </>
              )}
            </div>
          </article>

          <article className="card workspace-section stack-sm">
            <div className="workspace-section-header">
              <div className="workspace-section-heading">
                <h3>Client-Specific Phase</h3>
              </div>
              <button
                className="button button-secondary button-compact"
                type="button"
                aria-expanded={createPhaseOpen}
                aria-controls="create-client-specific-phase"
                onClick={() => setCreatePhaseOpen((current) => !current)}
              >
                {createPhaseOpen ? 'Close' : 'Add Phase'}
              </button>
            </div>
            {createPhaseOpen ? (
              <form id="create-client-specific-phase" className="stack-sm" onSubmit={createClientPhase}>
                <p className="workspace-section-copy">
                  Add client-only work when the template needs to be adapted for a specific onboarding instance.
                </p>
                <div className="grid-2">
                  <label className="field">
                    <span>Phase name *</span>
                    <input
                      required
                      value={createPhaseForm.name}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, name: event.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span>Sequence position (optional)</span>
                    <input
                      type="number"
                      min={1}
                      value={createPhaseForm.sequence_position}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, sequence_position: event.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span>Target duration days (optional)</span>
                    <input
                      type="number"
                      min={1}
                      value={createPhaseForm.target_duration_days}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, target_duration_days: event.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span>Description (optional)</span>
                    <input
                      value={createPhaseForm.description}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, description: event.target.value }))}
                    />
                  </label>
                  <label className="field span-2">
                    <span>Internal notes (optional)</span>
                    <textarea
                      rows={2}
                      value={createPhaseForm.internal_notes}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, internal_notes: event.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span>Initial step name *</span>
                    <input
                      required
                      value={createPhaseForm.initial_step_name}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, initial_step_name: event.target.value }))}
                    />
                  </label>
                  <label className="field span-2">
                    <span>Initial step description</span>
                    <textarea
                      rows={3}
                      value={createPhaseForm.initial_step_description}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, initial_step_description: event.target.value }))}
                    />
                  </label>
                  <label className="field span-2">
                    <span>Initial step notes</span>
                    <textarea
                      rows={3}
                      value={createPhaseForm.initial_step_notes}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, initial_step_notes: event.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span>Initial step order (optional)</span>
                    <input
                      type="number"
                      min={1}
                      value={createPhaseForm.initial_step_order}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, initial_step_order: event.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span>Initial step status (optional)</span>
                    <select
                      value={createPhaseForm.initial_step_status}
                      onChange={(event) => setCreatePhaseForm((prev) => ({ ...prev, initial_step_status: event.target.value }))}
                    >
                      <option value="">Default (not_started)</option>
                      <option value="not_started">not_started</option>
                      <option value="in_progress">in_progress</option>
                      <option value="completed">completed</option>
                      <option value="skipped">skipped</option>
                      <option value="blocked">blocked</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Initial step responsibility (optional)</span>
                    <input
                      value={createPhaseForm.initial_step_responsibility}
                      onChange={(event) =>
                        setCreatePhaseForm((prev) => ({ ...prev, initial_step_responsibility: event.target.value }))
                      }
                    />
                  </label>
                  <label className="field span-2">
                    <span>Initial step owner (optional)</span>
                    <select
                      value={createPhaseForm.initial_step_owner_user_id}
                      onChange={(event) =>
                        setCreatePhaseForm((prev) => ({ ...prev, initial_step_owner_user_id: event.target.value }))
                      }
                    >
                      <option value="">Unassigned</option>
                      {clientUsers.map((user) => (
                        <option key={user.user_id} value={user.user_id}>
                          {user.name} · {user.email}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="inline-actions">
                  <button className="button button-primary" type="submit">Create Client Phase</button>
                </div>
              </form>
            ) : null}
          </article>
          <Modal
            open={Boolean(selectedStepForBlockers)}
            title={selectedStepForBlockers ? 'Blockers · ' + selectedStepForBlockers.step_order + '. ' + selectedStepForBlockers.name : 'Step Blockers'}
            description={selectedStepForBlockers ? (
              <>
                Create blockers and track resolution without cluttering the main instance view.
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
                    <p className="muted">{blockerViewFilter === 'resolved' ? 'No closed blockers yet. Switch to Active or All to manage open ones.' : blockerViewFilter === 'active' ? 'No active blockers right now. Use Create Blocker above to open a new one.' : 'This step has no blockers yet. Use Create Blocker above to start tracking one.'}</p>
                  </div>
                ) : (
                  <div className="template-phase-step-list">
                    {filteredStepBlockers.map((blocker) => {
                      const blockerForm = getBlockerActionForm(blocker);
                      const normalizedStatus = (blocker.status || '').toLowerCase();

                      return (
                        <div key={blocker.blocker_id} className="list-row">
                          <div className="inline-actions spread">
                            <div>
                              <p className="row-title">{blocker.title}</p>
                              {blocker.description ? <p className="muted">{blocker.description}</p> : null}
                              <p className="muted">
                                status: {blocker.status} · age: {formatBlockerAge(blocker.age_seconds)} · created: {blocker.created_at ? formatDate(blocker.created_at) : '-'}
                                {blocker.resolved_at ? ' · resolved: ' + formatDate(blocker.resolved_at) : ''}
                              </p>
                            </div>
                            <AdminStatusPill value={blocker.status} />
                          </div>

                          <div className="inline-actions" style={{ marginTop: 8 }}>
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
                              style={{ minWidth: 240 }}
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
                              style={{ minWidth: 200 }}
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
                          </div>

                          <div className="inline-actions" style={{ marginTop: 8 }}>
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
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </Modal>
        </>
      ) : null}
    </section>
  );
}
