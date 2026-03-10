'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

import TemplateTaskEditor from '../../../../components/admin/template-task-editor';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import CopyIdButton from '../../../../components/ui/copy-id-button';
import { EmptyState, LoadingState } from '../../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../../lib/api';
import {
  CreateTemplateTaskPayload,
  OnboardingTemplate,
  PhaseTemplate,
  TemplatePhase,
} from '../../../../types';

const defaultPhaseTasks = (): CreateTemplateTaskPayload[] => [
  {
    name: '',
    is_mandatory: true,
    requires_approval: false,
    requires_attachment: false,
  },
];

export default function TemplateDetailPage() {
  const { template_id } = useParams<{ template_id: string }>();
  const templateLookup = decodeURIComponent(template_id);
  const encodedTemplateLookup = encodeURIComponent(templateLookup);
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [template, setTemplate] = useState<OnboardingTemplate | null>(null);
  const [phaseCatalog, setPhaseCatalog] = useState<PhaseTemplate[]>([]);
  const [publishing, setPublishing] = useState(false);

  const [newPhaseName, setNewPhaseName] = useState('');
  const [newPhaseOrder, setNewPhaseOrder] = useState('');
  const [newPhaseTasks, setNewPhaseTasks] = useState<CreateTemplateTaskPayload[]>(
    defaultPhaseTasks(),
  );

  const [sourcePhaseTemplateId, setSourcePhaseTemplateId] = useState('');
  const [reusePhaseOrder, setReusePhaseOrder] = useState('');

  const [phaseOrderIds, setPhaseOrderIds] = useState<string[]>([]);

  async function loadTemplate() {
    try {
      const detail = await apiRequest<OnboardingTemplate>({
        path: `/onboarding-templates/${encodedTemplateLookup}`,
        userId,
      });
      setTemplate(detail);
      setPhaseOrderIds(detail.phases.map((phase) => phase.phase_template_id));
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
      setTemplate(null);
    }
  }

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [detail, catalog] = await Promise.allSettled([
        apiRequest<OnboardingTemplate>({ path: `/onboarding-templates/${encodedTemplateLookup}`, userId }),
        apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId }),
      ]);

      if (detail.status === 'fulfilled') {
        setTemplate(detail.value);
        setPhaseOrderIds(detail.value.phases.map((phase) => phase.phase_template_id));
      } else {
        const msg = normalizeErrorMessage(detail.reason);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }

      if (catalog.status === 'fulfilled') {
        setPhaseCatalog(catalog.value);
      }

      setLoading(false);
    }

    load();
  }, [encodedTemplateLookup, userId, notify]);

  const orderedPhases: TemplatePhase[] = useMemo(() => {
    if (!template) return [];
    const byId = new Map(template.phases.map((phase) => [phase.phase_template_id, phase]));
    return phaseOrderIds.map((id) => byId.get(id)).filter(Boolean) as TemplatePhase[];
  }, [template, phaseOrderIds]);

  function movePhase(index: number, delta: number) {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= phaseOrderIds.length) return;

    const copy = [...phaseOrderIds];
    const temp = copy[index];
    copy[index] = copy[nextIndex];
    copy[nextIndex] = temp;
    setPhaseOrderIds(copy);
  }

  async function savePhaseOrder() {
    const mutationLookup = encodeURIComponent(template?.template_id || templateLookup);
    try {
      await apiRequest({
        path: `/onboarding-templates/${mutationLookup}/phases/reorder`,
        method: 'POST',
        userId,
        body: { phase_template_ids: phaseOrderIds },
      });
      notify({ kind: 'success', title: 'Phase order updated' });
      loadTemplate();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function addPhase(event: FormEvent) {
    event.preventDefault();
    const mutationLookup = encodeURIComponent(template?.template_id || templateLookup);

    try {
      await apiRequest({
        path: `/onboarding-templates/${mutationLookup}/phases`,
        method: 'POST',
        userId,
        body: {
          name: newPhaseName,
          phase_order: newPhaseOrder ? Number(newPhaseOrder) : undefined,
          tasks: newPhaseTasks,
        },
      });
      notify({ kind: 'success', title: 'Phase added' });
      setNewPhaseName('');
      setNewPhaseOrder('');
      setNewPhaseTasks(defaultPhaseTasks());
      loadTemplate();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function reusePhase(event: FormEvent) {
    event.preventDefault();
    const mutationLookup = encodeURIComponent(template?.template_id || templateLookup);

    try {
      await apiRequest({
        path: `/onboarding-templates/${mutationLookup}/phases/reuse`,
        method: 'POST',
        userId,
        body: {
          source_phase_template_id: sourcePhaseTemplateId,
          phase_order: reusePhaseOrder ? Number(reusePhaseOrder) : undefined,
        },
      });
      notify({ kind: 'success', title: 'Phase reused' });
      setReusePhaseOrder('');
      loadTemplate();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function publishTemplate() {
    if (!template) return;
    const encodedTemplateID = encodeURIComponent(template.template_id);
    setPublishing(true);
    try {
      const updated = await apiRequest<OnboardingTemplate>({
        path: `/onboarding-templates/${encodedTemplateID}/publish`,
        method: 'PATCH',
        userId,
      });
      setTemplate(updated);
      notify({
        kind: 'success',
        title: 'Template published',
        description: `${updated.name} is now ${updated.status || 'published'}.`,
      });
      await loadTemplate();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPublishing(false);
    }
  }

  if (loading) return <LoadingState label="Loading template details..." />;

  if (!template) {
    return (
      <article className="card blocked">
        <h3>Template not found</h3>
        <p className="muted">Could not load template details.</p>
      </article>
    );
  }

  return (
    <section className="stack">
      <article className="card">
        <div className="inline-actions spread">
          <div>
            <h2>{template.name}</h2>
            <p className="muted">
              Version {template.version} · status: {(template.status || 'draft')} · category: {(template.category || 'general')}
            </p>
          </div>
          <div className="inline-actions">
            <CopyIdButton value={template.template_id} />
            <button
              type="button"
              className="button button-secondary"
              onClick={publishTemplate}
              disabled={(template.status || 'draft').toLowerCase() === 'published' || publishing}
            >
              {publishing
                ? 'Publishing...'
                : (template.status || 'draft').toLowerCase() === 'published'
                  ? 'Published'
                  : 'Publish'}
            </button>
            <Link href="/admin/templates" className="button button-secondary">Back</Link>
          </div>
        </div>
      </article>

      <article className="card">
        <div className="inline-actions spread">
          <h3>Phases and Tasks</h3>
          <button type="button" className="button button-primary" onClick={savePhaseOrder}>Save Phase Order</button>
        </div>
        {orderedPhases.length === 0 ? <EmptyState label="No phases in this template." /> : orderedPhases.map((phase, index) => (
          <div key={phase.phase_template_id} className="panel">
            <div className="inline-actions spread">
              <div>
                <p className="row-title">{index + 1}. {phase.name}</p>
                <p className="muted">phase_template_id: {phase.phase_template_id}</p>
              </div>
              <div className="inline-actions">
                <button type="button" className="button button-ghost" onClick={() => movePhase(index, -1)}>Up</button>
                <button type="button" className="button button-ghost" onClick={() => movePhase(index, 1)}>Down</button>
                <CopyIdButton value={phase.phase_template_id} />
                <Link href={`/admin/phases/${phase.phase_template_id}`} className="button button-ghost">Open Phase</Link>
              </div>
            </div>

            {phase.tasks.map((task) => (
              <div key={task.step_template_id} className="list-row">
                <div>
                  <p>{task.step_order}. {task.name}</p>
                  <p className="muted">Mandatory: {String(task.is_mandatory)} · Approval: {String(task.requires_approval)} · Attachment: {String(task.requires_attachment)}</p>
                </div>
                <CopyIdButton value={task.step_template_id} />
              </div>
            ))}
          </div>
        ))}
      </article>

      <article className="card">
        <h3>Add Phase</h3>
        <form className="stack" onSubmit={addPhase}>
          <div className="grid-2">
            <label className="field"><span>Name *</span><input required value={newPhaseName} onChange={(e) => setNewPhaseName(e.target.value)} /></label>
            <label className="field"><span>phase_order (optional)</span><input type="number" min={1} value={newPhaseOrder} onChange={(e) => setNewPhaseOrder(e.target.value)} /></label>
          </div>
          <TemplateTaskEditor tasks={newPhaseTasks} onChange={setNewPhaseTasks} prefix="add-phase" />
          <button className="button button-primary" type="submit">Add Phase</button>
        </form>
      </article>

      <article className="card">
        <h3>Reuse Phase</h3>
        <form className="grid-2" onSubmit={reusePhase}>
          <label className="field"><span>source_phase_template_id *</span><select required value={sourcePhaseTemplateId} onChange={(e) => setSourcePhaseTemplateId(e.target.value)}><option value="">Select source</option>{phaseCatalog.map((item) => <option key={item.phase_template_id} value={item.phase_template_id}>{item.template_name} · {item.phase_order}. {item.name}</option>)}</select></label>
          <label className="field"><span>phase_order (optional)</span><input type="number" min={1} value={reusePhaseOrder} onChange={(e) => setReusePhaseOrder(e.target.value)} /></label>
          <div className="inline-actions"><button className="button button-primary" type="submit">Reuse Phase</button></div>
        </form>
      </article>
    </section>
  );
}
