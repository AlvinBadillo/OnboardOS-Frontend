'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import { AdminPageIntro } from '../../../../components/admin/admin-primitives';
import TemplateTaskEditor from '../../../../components/admin/template-task-editor';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import { apiRequest, normalizeErrorMessage } from '../../../../lib/api';
import {
  CreateOnboardingTemplatePayload,
  CreateTemplatePhasePayload,
  CreateTemplateTaskPayload,
  OnboardingTemplate,
  PhaseTemplate,
  StepTemplate,
} from '../../../../types';

const defaultPhase = (): CreateTemplatePhasePayload => ({
  name: '',
  description: '',
  tasks: [
    {
      name: '',
      description: '',
      is_mandatory: true,
      requires_approval: false,
      requires_attachment: false,
    },
  ],
});

function cloneTask(task: {
  step_definition_id?: string | null;
  name: string;
  description?: string | null;
  is_mandatory?: boolean;
  requires_approval?: boolean;
  requires_attachment?: boolean;
}): CreateTemplateTaskPayload {
  return {
    name: task.name,
    description: task.description || '',
    is_mandatory: task.is_mandatory ?? true,
    requires_approval: task.requires_approval ?? false,
    requires_attachment: task.requires_attachment ?? false,
    source_step_definition_id: task.step_definition_id || undefined,
  };
}

function clonePhase(phase: {
  phase_definition_id?: string | null;
  name: string;
  description?: string | null;
  tasks: Array<{
    name: string;
    description?: string | null;
    is_mandatory?: boolean;
    requires_approval?: boolean;
    requires_attachment?: boolean;
  }>;
}): CreateTemplatePhasePayload {
  return {
    name: phase.name,
    description: phase.description || '',
    tasks: phase.tasks.map(cloneTask),
    source_phase_definition_id: phase.phase_definition_id || undefined,
  };
}

export default function CreateTemplatePage() {
  const pathname = usePathname();
  const { userId } = useDevUser();
  const { notify } = useToast();
  const workspaceBase = pathname.startsWith('/onboarding-manager') ? '/onboarding-manager' : '/admin';

  const [name, setName] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [phases, setPhases] = useState<CreateTemplatePhasePayload[]>([defaultPhase()]);
  const [phaseCatalog, setPhaseCatalog] = useState<PhaseTemplate[]>([]);
  const [stepCatalog, setStepCatalog] = useState<StepTemplate[]>([]);
  const [sourcePhaseTemplateId, setSourcePhaseTemplateId] = useState('');
  const [sourceStepTemplateIds, setSourceStepTemplateIds] = useState<Record<number, string>>({});

  useEffect(() => {
    async function loadCatalogs() {
      try {
        const [availablePhases, availableSteps] = await Promise.all([
          apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId }),
          apiRequest<StepTemplate[]>({ path: '/step-templates', userId }),
        ]);

        setPhaseCatalog(availablePhases);
        setStepCatalog(availableSteps);
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
    }

    loadCatalogs();
  }, [notify, userId]);

  async function reusePhase() {
    if (!sourcePhaseTemplateId) {
      notify({ kind: 'info', title: 'Select a phase', description: 'Choose a reusable phase before adding it.' });
      return;
    }

    const source = phaseCatalog.find((item) => item.phase_template_id === sourcePhaseTemplateId || item.phase_definition_id === sourcePhaseTemplateId);
    if (!source) {
      notify({ kind: 'error', title: 'Phase unavailable', description: 'The selected reusable phase was not found.' });
      return;
    }

    try {
      const template = await apiRequest<OnboardingTemplate>({
        path: `/onboarding-templates/${encodeURIComponent(source.template_id)}`,
        userId,
      });
      const phase = template.phases.find((item) => (item.phase_definition_id || item.phase_template_id) === sourcePhaseTemplateId || item.phase_template_id === source.template_phase_id);

      if (!phase) {
        notify({ kind: 'error', title: 'Phase unavailable', description: 'The selected reusable phase could not be loaded.' });
        return;
      }

      const sourcePhaseDefinitionId = source.phase_definition_id || source.phase_template_id;
      setPhases((current) => [...current, {
        ...clonePhase({ ...phase, phase_definition_id: sourcePhaseDefinitionId }),
        source_phase_definition_id: sourcePhaseDefinitionId,
      }]);
      setSourcePhaseTemplateId('');
      notify({ kind: 'success', title: 'Phase reused', description: `${phase.name} added to the draft.` });
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  function reuseStep(phaseIndex: number) {
    const sourceStepTemplateId = sourceStepTemplateIds[phaseIndex];
    if (!sourceStepTemplateId) {
      notify({ kind: 'info', title: 'Select a step', description: 'Choose a reusable step before adding it.' });
      return;
    }

    const source = stepCatalog.find((item) => item.step_template_id === sourceStepTemplateId || item.step_definition_id === sourceStepTemplateId);
    if (!source) {
      notify({ kind: 'error', title: 'Step unavailable', description: 'The selected reusable step was not found.' });
      return;
    }

    setPhases((current) => {
      const copy = [...current];
      const phase = copy[phaseIndex];
      copy[phaseIndex] = {
        ...phase,
        tasks: [...phase.tasks, {
          ...cloneTask({ ...source, step_definition_id: source.step_definition_id || source.step_template_id }),
          source_step_definition_id: source.step_definition_id || source.step_template_id,
        }],
      };
      return copy;
    });
    setSourceStepTemplateIds((current) => ({ ...current, [phaseIndex]: '' }));
    notify({ kind: 'success', title: 'Step reused', description: `${source.name} added to this phase.` });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();

    const payload: CreateOnboardingTemplatePayload = {
      name,
      status,
      phases,
    };

    try {
      const created = await apiRequest<{ template_id: string; name: string }>({
        path: '/onboarding-templates',
        method: 'POST',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Template created', description: `${created.name} (${created.template_id})` });
      setName('');
      setStatus('draft');
      setPhases([defaultPhase()]);
      setSourcePhaseTemplateId('');
      setSourceStepTemplateIds({});
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  return (
    <section className="stack">
      <AdminPageIntro
        label="Template Builder"
        title="Create Onboarding Template"
        description="Compose the draft or published template structure here, then expand it later from the template workspace."
        actions={<Link href={`${workspaceBase}/templates`} className="button button-secondary">Back</Link>}
      />

      <article className="card workspace-section">
        <form className="stack" onSubmit={submit}>
          <div className="grid-2">
            <label className="field"><span>Name *</span><input required value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span>Status</span><select value={status} onChange={(e) => setStatus(e.target.value as 'draft' | 'published')}><option value="draft">draft</option><option value="published">published</option></select></label>
          </div>

          {phases.map((phase, index) => (
            <div key={`phase-${index}`} className="panel">
              <div className="inline-actions spread">
                <label className="field" style={{ width: '100%' }}>
                  <span>Phase Name *</span>
                  <input
                    required
                    value={phase.name}
                    onChange={(event) => {
                      const copy = [...phases];
                      copy[index] = { ...phase, name: event.target.value };
                      setPhases(copy);
                    }}
                  />
                </label>
                {phases.length > 1 ? <button type="button" className="button button-ghost" onClick={() => setPhases(phases.filter((_, idx) => idx !== index))}>Remove Phase</button> : null}
              </div>

              <label className="field">
                <span>Phase Description</span>
                <textarea
                  rows={3}
                  value={phase.description || ''}
                  onChange={(event) => {
                    const copy = [...phases];
                    copy[index] = { ...phase, description: event.target.value };
                    setPhases(copy);
                  }}
                />
              </label>

              <TemplateTaskEditor
                tasks={phase.tasks}
                onChange={(tasks) => {
                  const copy = [...phases];
                  copy[index] = { ...phase, tasks };
                  setPhases(copy);
                }}
                prefix={`create-template-${index}`}
              />

              <div className="grid-2" style={{ marginTop: '1rem' }}>
                <label className="field">
                  <span>Reuse Existing Step</span>
                  <select
                    value={sourceStepTemplateIds[index] || ''}
                    onChange={(event) => setSourceStepTemplateIds((current) => ({
                      ...current,
                      [index]: event.target.value,
                    }))}
                  >
                    <option value="">Select source step</option>
                    {stepCatalog.map((item) => (
                      <option key={item.step_template_id} value={item.step_template_id}>
                        {item.template_name} · {item.phase_name} · {item.step_order}. {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="inline-actions" style={{ alignSelf: 'end' }}>
                  <button type="button" className="button button-secondary" onClick={() => reuseStep(index)}>
                    Reuse Step
                  </button>
                </div>
              </div>
            </div>
          ))}

          <div className="grid-2">
            <label className="field">
              <span>Reuse Existing Phase</span>
              <select value={sourcePhaseTemplateId} onChange={(event) => setSourcePhaseTemplateId(event.target.value)}>
                <option value="">Select source phase</option>
                {phaseCatalog.map((item) => (
                  <option key={item.phase_template_id} value={item.phase_template_id}>
                    {item.template_name} · {item.phase_order}. {item.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="inline-actions" style={{ alignSelf: 'end' }}>
              <button type="button" className="button button-secondary" onClick={reusePhase}>Reuse Phase</button>
            </div>
          </div>

          <div className="inline-actions">
            <button type="button" className="button button-secondary" onClick={() => setPhases([...phases, defaultPhase()])}>Add Phase</button>
            <button className="button button-primary" type="submit">Create Template</button>
          </div>
        </form>
      </article>
    </section>
  );
}
