'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../../components/admin/admin-primitives';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import CopyIdButton from '../../../../components/ui/copy-id-button';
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
    return clientUsersById.get(ownerUserId)?.name || ownerUserId;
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
        const [row, availableTemplates, assignedUsers] = await Promise.all([
          apiRequest<Client>({ path: `/clients/${client_id}`, userId }),
          apiRequest<OnboardingTemplate[]>({
            path: '/onboarding-templates',
            userId,
            query: { limit: 200, offset: 0 },
          }),
          apiRequest<User[]>({
            path: '/users',
            userId,
            query: { client_id, limit: 200, offset: 0 },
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
        setClientUsers(assignedUsers);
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
      `Delete onboarding instance "${instanceLabel}" for ${client.name}? This will remove the current pipeline from this client.`,
    );
    if (!firstConfirm) return;

    const secondConfirm = window.confirm(
      'This permanently deletes the onboarding instance and all nested phases, steps, blockers, and related audit rows. This cannot be undone. Continue?',
    );
    if (!secondConfirm) return;

    const typedConfirmation = window.prompt(
      `Type DELETE ${instance.instance_id} to confirm permanent removal of this onboarding instance.`,
      '',
    );
    if (typedConfirmation !== `DELETE ${instance.instance_id}`) {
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
            <CopyIdButton value={client.client_id} />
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
              <span>ready for onboarding when the backend rules allow it</span>
            </div>
            <div className="workspace-metric-chip">
              <span>published templates</span>
              <strong>{publishedTemplates.length}</strong>
              <span>available to start a pipeline for this client</span>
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
        <p><strong>Billing Address:</strong> {client.billing_address || '-'}</p>
        <p><strong>Notes:</strong> {client.notes || '-'}</p>
        <p><strong>Created:</strong> {formatDate(client.created_at)}</p>
        <p><strong>Updated:</strong> {formatDate(client.updated_at)}</p>
      </article>

      <article className="card workspace-section stack-sm">
        <div className="workspace-section-header">
          <div className="workspace-section-heading">
            <h3>Start / Load Onboarding</h3>
            <p className="workspace-section-copy">
              Assign a published template to create a pipeline, or switch between this client&apos;s existing onboarding instances without using raw database IDs.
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
        </div>

        <p className="workspace-note instance-selection-note">
          {onboardingDetail
            ? `Viewing ${instanceDisplayName(onboardingDetail.onboarding_instance)}. Select another instance above to switch the live flow.`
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
            Remove Current Instance
          </button>
          {onboardingDetail ? (
            <Link href="#instance-workspace" className="button button-secondary">
              Jump to Instance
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
          <article className="card workspace-section workspace-section-dark stack-sm">
            <div className="inline-actions spread">
              <div>
                <h3>Onboarding Pipeline</h3>
                <p className="workspace-section-copy">
                  instance: {instanceDisplayName(onboardingDetail.onboarding_instance)} · status: {onboardingDetail.onboarding_instance.status}
                </p>
              </div>
              <div className="inline-actions">
                <CopyIdButton value={onboardingDetail.onboarding_instance.instance_id} />
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => loadPipeline(onboardingLookupValue(onboardingDetail.onboarding_instance))}
                >
                  Refresh
                </button>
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
                  Read the active onboarding instance from left to right, preview phase detail in a modal, and jump into the detailed workspace when you need deeper controls.
                </p>
              </div>
              <div className="template-flow-stage-actions">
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
                <div className="inline-actions">
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => loadPipeline(onboardingDetail.onboarding_instance.instance_id, { suppressMissingLookupNotice: true })}
                  >
                    Refresh
                  </button>
                  <Link href="#instance-workspace" className="button button-primary">
                    Instance Workspace
                  </Link>
                </div>
              </div>
            </div>

            {orderedPipelinePhases.length === 0 ? <EmptyState label="No phases found for this pipeline." /> : (
              <>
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
                              {step.approval_status ? <AdminStatusPill value={'approval ' + step.approval_status} /> : null}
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
                              <Link href="#instance-workspace" className="button button-ghost">
                                More Info
                              </Link>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <p className="workspace-note template-flow-note">
                  Scroll sideways when the instance grows. The modal gives a focused phase summary, while the workspace below keeps all editing and status controls.
                </p>
              </>
            )}
          </article>

          <article className="card workspace-section stack-sm">
            <div className="workspace-section-header">
              <div className="workspace-section-heading">
                <h3>Create Client-Specific Phase</h3>
                <p className="workspace-section-copy">
                  Add client-only work when the template needs to be adapted for a specific onboarding instance.
                </p>
              </div>
            </div>
            <form className="stack-sm" onSubmit={createClientPhase}>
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
                  <span>Initial step owner_user_id (optional)</span>
                  <input
                    value={createPhaseForm.initial_step_owner_user_id}
                    onChange={(event) =>
                      setCreatePhaseForm((prev) => ({ ...prev, initial_step_owner_user_id: event.target.value }))
                    }
                  />
                </label>
              </div>
              <div className="inline-actions">
                <button className="button button-primary" type="submit">Create Client Phase</button>
              </div>
            </form>
          </article>

          <article id="instance-workspace" className="card workspace-section workspace-section-dark stack-sm">
            <div className="workspace-section-header">
              <div className="workspace-section-heading">
                <h3>Instance Workspace</h3>
                <p className="workspace-section-copy">
                  Detailed controls for the loaded onboarding instance. Manage statuses, assign owners, and adapt client-specific work when the live pipeline needs intervention.
                </p>
              </div>
            </div>
            {orderedPipelinePhases.length === 0 ? <EmptyState label="No phases found for this pipeline." /> : null}
            {orderedPipelinePhases
              .map((phase) => {
                const phaseTasksDone = phase.steps.every((s) => s.status === 'completed' || s.status === 'skipped');
                const canComplete = phase.status === 'in_progress' || phase.status === 'blocked';

                return (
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
                          status: {phase.status} · client-specific: {String(phase.is_client_specific)}
                          {phase.completed_at ? ` · completed: ${formatDate(phase.completed_at)}` : null}
                          {phase.completed_by_user_id ? ` · by: ${phase.completed_by_user_id}` : null}
                        </p>
                      </div>
                      <div className="inline-actions">
                        <CopyIdButton value={phase.phase_instance_id} />
                        {canComplete && phaseTasksDone ? (
                          <button
                            className="button button-primary"
                            type="button"
                            onClick={() => completePhase(phase, false)}
                          >
                            Complete Phase
                          </button>
                        ) : null}
                        {canComplete ? (
                          <button
                            className="button button-ghost"
                            type="button"
                            onClick={() => completePhase(phase, true)}
                          >
                            Override Complete
                          </button>
                        ) : null}
                        {phase.is_client_specific ? (
                          <>
                            <button
                              className="button button-ghost"
                              type="button"
                              onClick={() => moveClientPhase(phase, -1)}
                              disabled={phase.status === 'completed' || phase.phase_order <= 1}
                            >
                              Up
                            </button>
                            <button
                              className="button button-ghost"
                              type="button"
                              onClick={() => moveClientPhase(phase, 1)}
                              disabled={phase.status === 'completed' || phase.phase_order >= orderedPipelinePhases.length}
                            >
                              Down
                            </button>
                            <button
                              className="button button-ghost"
                              type="button"
                              onClick={() => updateClientPhase(phase)}
                              disabled={phase.status === 'completed'}
                            >
                              Edit
                            </button>
                            <button
                              className="button button-ghost"
                              type="button"
                              onClick={() => deleteClientPhase(phase)}
                              disabled={phase.status === 'completed'}
                            >
                              Delete
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>

                    {phase.is_client_specific ? (
                      <div className="panel stack-sm">
                        <p className="row-title">Add Client Step</p>
                        <div className="grid-2">
                          <label className="field">
                            <span>Step name *</span>
                            <input
                              value={getClientStepForm(phase.phase_instance_id).name}
                              onChange={(event) =>
                                setClientStepForms((prev) => ({
                                  ...prev,
                                  [phase.phase_instance_id]: {
                                    ...getClientStepForm(phase.phase_instance_id),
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
                              value={getClientStepForm(phase.phase_instance_id).step_order}
                              onChange={(event) =>
                                setClientStepForms((prev) => ({
                                  ...prev,
                                  [phase.phase_instance_id]: {
                                    ...getClientStepForm(phase.phase_instance_id),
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
                              value={getClientStepForm(phase.phase_instance_id).description}
                              onChange={(event) =>
                                setClientStepForms((prev) => ({
                                  ...prev,
                                  [phase.phase_instance_id]: {
                                    ...getClientStepForm(phase.phase_instance_id),
                                    description: event.target.value,
                                  },
                                }))
                              }
                            />
                          </label>
                          <label className="field span-2">
                            <span>Notes</span>
                            <textarea
                              rows={3}
                              value={getClientStepForm(phase.phase_instance_id).notes}
                              onChange={(event) =>
                                setClientStepForms((prev) => ({
                                  ...prev,
                                  [phase.phase_instance_id]: {
                                    ...getClientStepForm(phase.phase_instance_id),
                                    notes: event.target.value,
                                  },
                                }))
                              }
                            />
                          </label>
                          <label className="field">
                            <span>Status (optional)</span>
                            <select
                              value={getClientStepForm(phase.phase_instance_id).status}
                              onChange={(event) =>
                                setClientStepForms((prev) => ({
                                  ...prev,
                                  [phase.phase_instance_id]: {
                                    ...getClientStepForm(phase.phase_instance_id),
                                    status: event.target.value,
                                  },
                                }))
                              }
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
                            <span>Responsibility (optional)</span>
                            <input
                              value={getClientStepForm(phase.phase_instance_id).responsibility}
                              onChange={(event) =>
                                setClientStepForms((prev) => ({
                                  ...prev,
                                  [phase.phase_instance_id]: {
                                    ...getClientStepForm(phase.phase_instance_id),
                                    responsibility: event.target.value,
                                  },
                                }))
                              }
                            />
                          </label>
                          <label className="field span-2">
                            <span>owner_user_id (optional)</span>
                            <input
                              value={getClientStepForm(phase.phase_instance_id).owner_user_id}
                              onChange={(event) =>
                                setClientStepForms((prev) => ({
                                  ...prev,
                                  [phase.phase_instance_id]: {
                                    ...getClientStepForm(phase.phase_instance_id),
                                    owner_user_id: event.target.value,
                                  },
                                }))
                              }
                            />
                          </label>
                        </div>
                        <div className="inline-actions">
                          <button
                            className="button button-secondary"
                            type="button"
                            onClick={() => createClientStep(phase)}
                            disabled={phase.status === 'completed'}
                          >
                            Add Client Step
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {phase.description ? <p className="muted">{phase.description}</p> : null}
                    {phase.steps.length === 0 ? <EmptyState label="No tasks in this phase." /> : null}
                    {phase.steps.map((step) => {
                      const stepInput = ownerInputs[step.step_instance_id] || {
                        owner_user_id: step.owner_user_id || '',
                        reason: '',
                      };
                      const stepBlockers = (step.blockers || [])
                        .slice()
                        .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
                      const openBlockerCount = stepBlockers.filter((item) => ['open', 'in_progress'].includes((item.status || '').toLowerCase())).length;
                      const stepAttachments = attachmentsByStep[step.step_instance_id] || [];
                      const isAttachmentMissing = Boolean(step.requires_attachment && stepAttachments.length === 0);
                      const isAttachmentBusy = Boolean(attachmentLoading[step.step_instance_id]);
                      const noteValue = noteInputs[step.step_instance_id] ?? step.notes ?? '';
                      const ownerLabel = formatOwnerName(step.owner_user_id);

                      return (
                        <div
                          key={step.step_instance_id}
                          id={`step-${step.step_instance_id}`}
                          className="list-row"
                          style={focusedStepId === step.step_instance_id ? { outline: '2px solid var(--primary)', outlineOffset: 4 } : undefined}
                        >
                          <div>
                            <div className="inline-actions">
                              <p className="row-title">
                                {step.step_order}. {step.name}
                              </p>
                              <AdminStatusPill value={step.status} />
                              {step.approval_status ? <AdminStatusPill value={'approval ' + step.approval_status} /> : null}
                              {step.requires_attachment ? <AdminStatusPill value="attachment" /> : null}
                              {isAttachmentMissing ? <AdminStatusPill value="missing attachment" /> : null}
                            </div>
                            <p className="muted">
                              status: {step.status} · approval: {step.approval_status || 'none'} · responsibility: {step.responsibility} · owner: {ownerLabel}
                              {step.closed_at ? ` · completed: ${formatDate(step.closed_at)}` : null}
                            </p>
                            {step.description ? <p className="muted">Description: {step.description}</p> : null}
                            {step.notes ? <p className="muted">Notes: {step.notes}</p> : null}
                            {isAttachmentMissing ? (
                              <p className="muted">Required attachment missing. Upload a supported file before completing this step.</p>
                            ) : null}
                          </div>
                          <div className="inline-actions">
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
                              className="search-input"
                              style={{ minWidth: 190 }}
                              value={stepInput.owner_user_id}
                              onChange={(event) =>
                                setOwnerInputs((prev) => ({
                                  ...prev,
                                  [step.step_instance_id]: {
                                    ...stepInput,
                                    owner_user_id: event.target.value,
                                  },
                                }))
                              }
                            >
                              <option value="">Select client user</option>
                              {clientUsers.map((item) => (
                                <option key={item.user_id} value={item.user_id}>
                                  {item.name || item.email} ({item.email})
                                </option>
                              ))}
                            </select>
                            <input
                              className="search-input"
                              style={{ minWidth: 190 }}
                              placeholder="reason (optional)"
                              value={stepInput.reason}
                              onChange={(event) =>
                                setOwnerInputs((prev) => ({
                                  ...prev,
                                  [step.step_instance_id]: {
                                    ...stepInput,
                                    reason: event.target.value,
                                  },
                                }))
                              }
                            />
                            <button className="button button-secondary" type="button" onClick={() => assignStepOwner(step)}>
                              Assign Owner
                            </button>
                          </div>
                          <div className="inline-actions" style={{ marginTop: 8 }}>
                            <button
                              className="button button-secondary"
                              type="button"
                              onClick={() => setSelectedStepForBlockersId(step.step_instance_id)}
                            >
                              View Blockers ({stepBlockers.length})
                            </button>
                            {openBlockerCount > 0 ? <span className="muted">active blockers: {openBlockerCount}</span> : <span className="muted">no active blockers</span>}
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
                          <div className="panel subtle stack-sm" style={{ marginTop: 8 }}>
                            <div className="inline-actions spread">
                              <div>
                                <p className="row-title">Attachments ({stepAttachments.length})</p>
                                <p className="muted">PDF, PNG, JPEG, text, CSV, JSON, or ZIP up to 10 MB.</p>
                              </div>
                              {step.requires_attachment ? (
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
                              ) : null}
                            </div>
                            {stepAttachments.length === 0 ? (
                              <p className="muted">{step.requires_attachment ? 'No attachments uploaded yet.' : 'No attachments for this step.'}</p>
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
                        </div>
                      );
                    })}
                  </div>
                );
              })}
          </article>

          <Modal
            open={Boolean(selectedPreviewPhase)}
            title={selectedPreviewPhase ? `${selectedPreviewPhasePosition}. ${selectedPreviewPhase.name}` : 'Phase Preview'}
            description={selectedPreviewPhase ? (
              <>
                Live phase snapshot for {instanceDisplayName(onboardingDetail.onboarding_instance)}. Use <strong>More Info</strong> to jump into the full instance workspace below.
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
                    <p className="muted">Use the instance workspace below to add client-specific steps if this phase needs more work.</p>
                  </div>
                ) : (
                  <div className="template-phase-step-list">
                    {selectedPreviewPhase.steps.map((step) => (
                      <div key={step.step_instance_id} className="list-row template-phase-step-row">
                        <div className="template-phase-step-copy">
                          <p className="template-phase-step-title">{step.step_order}. {step.name}</p>
                          <div className="inline-actions template-phase-step-meta">
                            <AdminStatusPill value={step.status} />
                              {step.approval_status ? <AdminStatusPill value={'approval ' + step.approval_status} /> : null}
                            <span className="instance-flow-step-inline-meta">{step.responsibility}</span>
                            {step.owner_user_id ? <span className="instance-flow-step-inline-meta">{formatOwnerName(step.owner_user_id)}</span> : null}
                          </div>
                          <p className="muted">
                            status: {step.status} · approval: {step.approval_status || 'none'} · responsibility: {step.responsibility} · owner: {formatOwnerName(step.owner_user_id)}
                            {step.closed_at ? ` · completed: ${formatDate(step.closed_at)}` : null}
                          </p>
                          {step.description ? <p className="muted">Description: {step.description}</p> : null}
                          {step.notes ? <p className="muted">Notes: {step.notes}</p> : null}
                        </div>
                        <CopyIdButton value={step.step_instance_id} />
                      </div>
                    ))}
                  </div>
                )}

                <div className="inline-actions modal-actions">
                  <CopyIdButton value={selectedPreviewPhase.phase_instance_id} />
                  <Link href="#instance-workspace" className="button button-primary" onClick={() => setSelectedPhaseInstanceId(null)}>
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
      ) : null}
    </section>
  );
}
