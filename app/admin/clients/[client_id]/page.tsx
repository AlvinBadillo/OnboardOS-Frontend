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
  AssignStepOwnerPayload,
  Client,
  CreateClientPhasePayload,
  CreateOnboardingInstancePayload,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  OnboardingTemplate,
  PhaseInstance,
  StepInstance,
  UpdateClientPhasePayload,
} from '../../../../types';

type CreateClientPhaseFormState = {
  name: string;
  description: string;
  sequence_position: string;
  target_duration_days: string;
  internal_notes: string;
};

const defaultCreateClientPhaseForm: CreateClientPhaseFormState = {
  name: '',
  description: '',
  sequence_position: '',
  target_duration_days: '',
  internal_notes: '',
};

type OwnerInputState = Record<string, { owner_user_id: string; reason: string }>;

export default function ClientDetailPage() {
  const { client_id } = useParams<{ client_id: string }>();
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [client, setClient] = useState<Client | null>(null);
  const [templates, setTemplates] = useState<OnboardingTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [adminOverride, setAdminOverride] = useState(false);
  const [instanceLookupId, setInstanceLookupId] = useState('');
  const [onboardingDetail, setOnboardingDetail] = useState<OnboardingInstanceDetailResponse | null>(null);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [createPhaseForm, setCreatePhaseForm] = useState<CreateClientPhaseFormState>(defaultCreateClientPhaseForm);
  const [ownerInputs, setOwnerInputs] = useState<OwnerInputState>({});

  const publishedTemplates = useMemo(
    () => templates.filter((item) => (item.status || 'draft').toLowerCase() === 'published'),
    [templates],
  );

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

        setClient(row);
        setTemplates(availableTemplates);
        setSelectedTemplateId((current) => current || availableTemplates.find((item) => (item.status || '').toLowerCase() === 'published')?.template_id || '');
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
        setClient(null);
        setTemplates([]);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [client_id, userId, notify]);

  if (loading) return <LoadingState label="Loading client details..." />;

  if (!client) {
    return (
      <article className="card blocked">
        <h3>Client not found</h3>
        <p className="muted">Could not load client details.</p>
      </article>
    );
  }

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

  async function loadPipeline(instanceId: string) {
    const lookup = instanceId.trim();
    if (!lookup) {
      notify({ kind: 'info', title: 'Missing instance ID', description: 'Enter an onboarding instance ID to load.' });
      return;
    }

    setPipelineLoading(true);
    try {
      const detail = await apiRequest<OnboardingInstanceDetailResponse>({
        path: `/onboarding-instances/${lookup}`,
        userId,
      });
      setOnboardingDetail(detail);
      setInstanceLookupId(detail.onboarding_instance.instance_id);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
      setOnboardingDetail(null);
    } finally {
      setPipelineLoading(false);
    }
  }

  async function startOnboardingFromTemplate() {
    if (!selectedTemplateId) {
      notify({ kind: 'info', title: 'Template required', description: 'Choose a published template first.' });
      return;
    }

    const payload: CreateOnboardingInstancePayload = {
      client_id,
      template_id: selectedTemplateId,
      admin_override: adminOverride,
    };

    setPipelineLoading(true);
    try {
      const created = await apiRequest<OnboardingInstance>({
        path: '/onboarding-instances',
        method: 'POST',
        userId,
        body: payload,
      });

      notify({
        kind: 'success',
        title: 'Onboarding started',
        description: `Pipeline ${created.instance_id} was created.`,
      });

      await loadPipeline(created.instance_id);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPipelineLoading(false);
    }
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

    setPipelineLoading(true);
    try {
      await apiRequest<PhaseInstance>({
        path: `/onboarding-instances/${onboardingDetail.onboarding_instance.instance_id}/phases`,
        method: 'POST',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Client phase created' });
      setCreatePhaseForm(defaultCreateClientPhaseForm);
      await loadPipeline(onboardingDetail.onboarding_instance.instance_id);
    } catch (error) {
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
        await loadPipeline(onboardingDetail.onboarding_instance.instance_id);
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
        await loadPipeline(onboardingDetail.onboarding_instance.instance_id);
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
        await loadPipeline(onboardingDetail.onboarding_instance.instance_id);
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
          Assign a published template to create a pipeline, or load an existing pipeline by instance ID.
        </p>
        {publishedTemplates.length === 0 ? (
          <p className="muted">No published templates found. Create a template with status `published` first.</p>
        ) : null}
        <div className="grid-2">
          <label className="field">
            <span>Published template</span>
            <select
              value={selectedTemplateId}
              onChange={(event) => setSelectedTemplateId(event.target.value)}
            >
              <option value="">Select a template</option>
              {templates.map((item) => {
                const status = (item.status || 'draft').toLowerCase();
                const isPublished = status === 'published';
                return (
                  <option key={item.template_id} value={item.template_id} disabled={!isPublished}>
                    {item.name} v{item.version} · {(item.category || 'general')} · {status}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="field">
            <span>Existing onboarding instance ID</span>
            <input
              value={instanceLookupId}
              onChange={(event) => setInstanceLookupId(event.target.value)}
              placeholder="Paste instance_id to load"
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
          <button className="button button-secondary" type="button" onClick={() => loadPipeline(instanceLookupId)}>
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
                  instance_id: {onboardingDetail.onboarding_instance.instance_id} · status: {onboardingDetail.onboarding_instance.status}
                </p>
              </div>
              <div className="inline-actions">
                <CopyIdButton value={onboardingDetail.onboarding_instance.instance_id} />
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => loadPipeline(onboardingDetail.onboarding_instance.instance_id)}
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
              </div>
              <div className="inline-actions">
                <button className="button button-primary" type="submit">Create Client Phase</button>
              </div>
            </form>
          </article>

          <article className="card stack-sm">
            <h3>Pipeline Phases & Tasks</h3>
            {onboardingDetail.onboarding_instance.phases.length === 0 ? <EmptyState label="No phases found for this pipeline." /> : null}
            {onboardingDetail.onboarding_instance.phases
              .slice()
              .sort((a, b) => a.phase_order - b.phase_order)
              .map((phase) => (
                <div key={phase.phase_instance_id} className="panel subtle stack-sm">
                  <div className="inline-actions spread">
                    <div>
                      <p className="row-title">
                        {phase.phase_order}. {phase.name}
                      </p>
                      <p className="muted">
                        status: {phase.status} · client-specific: {String(phase.is_client_specific)}
                      </p>
                    </div>
                    <div className="inline-actions">
                      <CopyIdButton value={phase.phase_instance_id} />
                      {phase.is_client_specific ? (
                        <>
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
                          </p>
                        </div>
                        <div className="inline-actions">
                          <CopyIdButton value={step.step_instance_id} />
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
              ))}
          </article>
        </>
      ) : null}
    </section>
  );
}
