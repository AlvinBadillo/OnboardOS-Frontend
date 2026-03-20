'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';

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
  CompletePhaseResponse,
  CreateClientPhasePayload,
  CreateClientStepPayload,
  CreateOnboardingInstancePayload,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  OnboardingTemplate,
  PhaseInstance,
  StepInstance,
  UpdateClientPhasePayload,
  UpdateStepStatusResponse,
} from '../../../../types';

type CreateClientPhaseFormState = {
  name: string;
  description: string;
  sequence_position: string;
  target_duration_days: string;
  internal_notes: string;
  initial_step_name: string;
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
    step_order: string;
    status: string;
    responsibility: string;
    owner_user_id: string;
  }
>;

type PipelineLoadOptions = {
  silent?: boolean;
  suppressMissingLookupNotice?: boolean;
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

export default function ClientDetailPage() {
  const { client_id } = useParams<{ client_id: string }>();
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [client, setClient] = useState<Client | null>(null);
  const [templates, setTemplates] = useState<OnboardingTemplate[]>([]);
  const [selectedTemplateLookup, setSelectedTemplateLookup] = useState('');
  const [adminOverride, setAdminOverride] = useState(false);
  const [instanceLookup, setInstanceLookup] = useState('');
  const [onboardingDetail, setOnboardingDetail] = useState<OnboardingInstanceDetailResponse | null>(null);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [createPhaseForm, setCreatePhaseForm] = useState<CreateClientPhaseFormState>(defaultCreateClientPhaseForm);
  const [ownerInputs, setOwnerInputs] = useState<OwnerInputState>({});
  const [statusInputs, setStatusInputs] = useState<StatusInputState>({});
  const [clientStepForms, setClientStepForms] = useState<ClientStepFormState>({});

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

  async function loadPipeline(instanceIdOrName: string, options?: PipelineLoadOptions) {
    const lookup = instanceIdOrName.trim();
    if (!lookup) {
      if (!options?.suppressMissingLookupNotice) {
        notify({ kind: 'info', title: 'Missing instance lookup', description: 'Enter an onboarding instance name or ID to load.' });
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
      setInstanceLookup(onboardingLookupValue(detail.onboarding_instance));
    } catch (error) {
      if (!options?.silent) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
      setOnboardingDetail(null);
    } finally {
      setPipelineLoading(false);
    }
  }

  async function createOnboardingInstance(template: OnboardingTemplate) {
    const requestByName: CreateOnboardingInstancePayload = {
      client_id,
      template_name: template.name,
      admin_override: adminOverride,
    };
    const requestById: CreateOnboardingInstancePayload = {
      client_id,
      template_id: template.template_id,
      admin_override: adminOverride,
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
        const [row, availableTemplates] = await Promise.all([
          apiRequest<Client>({ path: `/clients/${client_id}`, userId }),
          apiRequest<OnboardingTemplate[]>({
            path: '/onboarding-templates',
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
        setTemplates(availableTemplates);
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
        if (assignedInstances.length > 0) {
          const preferred = assignedInstances[0];
          const lookup = onboardingLookupValue(preferred);
          if (lookup) {
            await loadPipeline(lookup, { silent: true, suppressMissingLookupNotice: true });
          }
        } else {
          setOnboardingDetail(null);
        }
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
        setClient(null);
        setTemplates([]);
        setOnboardingDetail(null);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [client_id, userId, notify]);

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
      step_order: '',
      status: '',
      responsibility: '',
      owner_user_id: '',
    };
  }

  async function startOnboardingFromTemplate() {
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
        description: `Pipeline ${createdLookup || created.instance_id} was created.`,
      });

      if (createdLookup) {
        await loadPipeline(createdLookup, { suppressMissingLookupNotice: true });
      }
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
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

  async function assignStepOwner(step: StepInstance) {
    const form = ownerInputs[step.step_instance_id] || { owner_user_id: step.owner_user_id || '', reason: '' };
    const ownerUserID = form.owner_user_id.trim();
    if (!ownerUserID) {
      notify({ kind: 'info', title: 'Owner required', description: 'Enter an owner user ID first.' });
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

  return (
    <section className="stack">
      <article className="card">
        <div className="inline-actions spread">
          <div>
            <h2>{client.name}</h2>
            <p className="muted">Status: {client.status}</p>
          </div>
          <div className="inline-actions">
            <CopyIdButton value={client.client_id} />
            <Link href="/admin/clients" className="button button-secondary">Back</Link>
          </div>
        </div>
      </article>

      <article className="card details-grid">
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

      <article className="card stack-sm">
        <h3>Start / Load Onboarding</h3>
        <p className="muted">
          Assign a published template to create a pipeline, or load an existing pipeline by instance name or ID.
        </p>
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
            <input
              value={instanceLookup}
              onChange={(event) => setInstanceLookup(event.target.value)}
              placeholder="Paste onboarding instance name or ID"
            />
          </label>
        </div>

        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={adminOverride}
            onChange={(event) => setAdminOverride(event.target.checked)}
          />
          Use admin override (only if backend allows)
        </label>

        <div className="inline-actions">
          <button className="button button-primary" type="button" onClick={startOnboardingFromTemplate}>
            Start Onboarding From Template
          </button>
          <button className="button button-secondary" type="button" onClick={() => loadPipeline(instanceLookup)}>
            Load Pipeline
          </button>
        </div>
      </article>

      {pipelineLoading ? <LoadingState label="Loading onboarding pipeline..." /> : null}

      {onboardingDetail ? (
        <>
          <article className="card stack-sm">
            <div className="inline-actions spread">
              <div>
                <h3>Onboarding Pipeline</h3>
                <p className="muted">
                  instance: {onboardingDetail.onboarding_instance.name || onboardingDetail.onboarding_instance.instance_name || onboardingDetail.onboarding_instance.instance_id} · status: {onboardingDetail.onboarding_instance.status}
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

          <article className="card stack-sm">
            <h3>Create Client-Specific Phase</h3>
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

          <article className="card stack-sm">
            <h3>Pipeline Phases & Tasks</h3>
            {orderedPipelinePhases.length === 0 ? <EmptyState label="No phases found for this pipeline." /> : null}
            {orderedPipelinePhases
              .map((phase) => {
                const phaseTasksDone = phase.steps.every((s) => s.status === 'completed' || s.status === 'skipped');
                const canComplete = phase.status === 'in_progress' || phase.status === 'blocked';

                return (
                <div key={phase.phase_instance_id} className="panel subtle stack-sm">
                  <div className="inline-actions spread">
                    <div>
                      <p className="row-title">
                        {phase.phase_order}. {phase.name}
                      </p>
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

                    return (
                      <div key={step.step_instance_id} className="list-row">
                        <div>
                          <p className="row-title">
                            {step.step_order}. {step.name}
                          </p>
                          <p className="muted">
                            status: {step.status} · responsibility: {step.responsibility} · owner: {step.owner_user_id || '-'}
                            {step.closed_at ? ` · completed: ${formatDate(step.closed_at)}` : null}
                          </p>
                        </div>
                        <div className="inline-actions">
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
                          <input
                            className="search-input"
                            style={{ minWidth: 190 }}
                            placeholder="owner_user_id"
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
                          />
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
                      </div>
                    );
                  })}
                </div>
                );
              })}
          </article>
        </>
      ) : null}
    </section>
  );
}
