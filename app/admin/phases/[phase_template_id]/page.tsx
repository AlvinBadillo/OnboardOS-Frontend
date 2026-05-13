'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';

import { AdminPageIntro, AdminStatusPill } from '../../../../components/admin/admin-primitives';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import { EmptyState, LoadingState } from '../../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../../lib/api';
import { OnboardingTemplate, PhaseTemplate, StepTemplate, TemplatePhase, TemplateTask } from '../../../../types';

export default function PhaseDetailPage() {
  const { phase_template_id } = useParams<{ phase_template_id: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const { userId } = useDevUser();
  const { notify } = useToast();
  const workspaceBase = pathname.startsWith('/onboarding-manager') ? '/onboarding-manager' : '/admin';

  const [loading, setLoading] = useState(true);
  const [phaseCatalog, setPhaseCatalog] = useState<PhaseTemplate[]>([]);
  const [stepCatalog, setStepCatalog] = useState<StepTemplate[]>([]);
  const [templateDetail, setTemplateDetail] = useState<OnboardingTemplate | null>(null);

  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newPhaseOrder, setNewPhaseOrder] = useState('');

  const [stepOrderIds, setStepOrderIds] = useState<string[]>([]);

  const [newStepName, setNewStepName] = useState('');
  const [newStepDescription, setNewStepDescription] = useState('');
  const [newStepOrder, setNewStepOrder] = useState('');
  const [newMandatory, setNewMandatory] = useState(true);
  const [newRequiresApproval, setNewRequiresApproval] = useState(false);
  const [newRequiresAttachment, setNewRequiresAttachment] = useState(false);

  const [sourceStepTemplateId, setSourceStepTemplateId] = useState('');
  const [reuseOrder, setReuseOrder] = useState('');

  const phaseMeta = useMemo(
    () => phaseCatalog.find((item) => item.phase_template_id === phase_template_id),
    [phaseCatalog, phase_template_id],
  );

  const phaseDetail = useMemo(() => {
    if (!templateDetail) return null;
    return templateDetail.phases.find((phase) => phase.phase_template_id === phase_template_id) || null;
  }, [templateDetail, phase_template_id]);

  const orderedSteps = useMemo(() => {
    if (!phaseDetail) return [];
    const byId = new Map(phaseDetail.tasks.map((step) => [step.step_template_id, step]));
    return stepOrderIds
      .map((id) => byId.get(id))
      .filter((step): step is NonNullable<typeof step> => Boolean(step));
  }, [phaseDetail, stepOrderIds]);

  async function load() {
    setLoading(true);
    try {
      const phases = await apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId });
      setPhaseCatalog(phases);
      const meta = phases.find((item) => item.phase_template_id === phase_template_id);

      if (!meta) {
        notify({ kind: 'error', title: 'Phase not found in catalog' });
        setTemplateDetail(null);
      } else {
        const detail = await apiRequest<OnboardingTemplate>({ path: `/onboarding-templates/${meta.template_id}`, userId });
        setTemplateDetail(detail);
      }

      const steps = await apiRequest<StepTemplate[]>({ path: '/step-templates', userId });
      setStepCatalog(steps);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setLoading(false);
    }
  }

  function findDraftPhaseAfterPublishedMutation(phases: PhaseTemplate[]) {
    if (!phaseMeta || !phaseDetail || (templateDetail?.status || '').toLowerCase() !== 'published') {
      return null;
    }

    const currentVersion = phaseMeta.template_version || 0;
    const candidates = phases
      .filter((item) => (
        item.phase_template_id !== phase_template_id
        && item.template_name === phaseMeta.template_name
        && item.name === phaseDetail.name
        && item.phase_order === phaseDetail.phase_order
        && (item.template_version || 0) > currentVersion
      ))
      .sort((a, b) => (b.template_version || 0) - (a.template_version || 0));

    return candidates[0] || null;
  }

  async function reloadAfterStepTemplateMutation() {
    const phases = await apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId });
    const draftPhase = findDraftPhaseAfterPublishedMutation(phases);

    if (draftPhase) {
      router.replace(`${workspaceBase}/phases/${encodeURIComponent(draftPhase.phase_template_id)}`);
      return;
    }

    await load();
  }

  useEffect(() => {
    load();
  }, [phase_template_id, userId]);

  useEffect(() => {
    if (!phaseDetail) return;
    setNewName(phaseDetail.name);
    setNewDescription(phaseDetail.description || '');
    setNewPhaseOrder(String(phaseDetail.phase_order));
    setStepOrderIds(phaseDetail.tasks.map((task) => task.step_template_id));
  }, [phaseDetail]);

  function navigateToPhase(nextPhaseTemplateId?: string) {
    const next = nextPhaseTemplateId?.trim();
    if (!next || next === phase_template_id) return false;
    router.replace(`/admin/phases/${encodeURIComponent(next)}`);
    return true;
  }

  async function navigateToPhaseForStep(stepTemplateId?: string) {
    const nextStepId = stepTemplateId?.trim();
    if (!nextStepId) return false;

    const steps = await apiRequest<StepTemplate[]>({ path: '/step-templates', userId });
    setStepCatalog(steps);

    const step = steps.find((item) => item.step_template_id === nextStepId);
    return navigateToPhase(step?.phase_template_id);
  }

  async function navigateToClonedPhaseAfterReorder() {
    if (!phaseMeta || !phaseDetail) return false;

    const phases = await apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId });
    setPhaseCatalog(phases);

    const currentVersion = phaseMeta.template_version || 0;
    const candidate = phases
      .filter((item) => (
        item.phase_template_id !== phase_template_id
        && item.template_name === phaseMeta.template_name
        && item.name === phaseDetail.name
        && (item.template_version || 0) > currentVersion
      ))
      .sort((a, b) => (b.template_version || 0) - (a.template_version || 0))[0];

    return navigateToPhase(candidate?.phase_template_id);
  }

  function moveStep(index: number, delta: number) {
    const next = index + delta;
    if (next < 0 || next >= stepOrderIds.length) return;
    const copy = [...stepOrderIds];
    const temp = copy[index];
    copy[index] = copy[next];
    copy[next] = temp;
    setStepOrderIds(copy);
  }

  async function updatePhase(event: FormEvent) {
    event.preventDefault();
    try {
      const updated = await apiRequest<TemplatePhase>({
        path: `/phase-templates/${phase_template_id}`,
        method: 'PATCH',
        userId,
        body: {
          name: newName || undefined,
          description: newDescription,
          phase_order: newPhaseOrder ? Number(newPhaseOrder) : undefined,
        },
      });
      notify({ kind: 'success', title: 'Phase template updated' });
      if (navigateToPhase(updated.phase_template_id)) return;
      load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function deletePhase() {
    if (!window.confirm('Delete this phase template?')) return;

    try {
      await apiRequest({ path: `/phase-templates/${phase_template_id}`, method: 'DELETE', userId });
      notify({ kind: 'success', title: 'Phase template deleted' });
      router.push(`${workspaceBase}/phases`);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function reorderSteps() {
    try {
      await apiRequest({
        path: `/phase-templates/${phase_template_id}/steps/reorder`,
        method: 'POST',
        userId,
        body: { step_template_ids: stepOrderIds },
      });
      notify({ kind: 'success', title: 'Step order updated' });
      if (await navigateToClonedPhaseAfterReorder()) return;
      load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function addStep(event: FormEvent) {
    event.preventDefault();
    try {
      const created = await apiRequest<TemplateTask>({
        path: `/phase-templates/${phase_template_id}/steps`,
        method: 'POST',
        userId,
        body: {
          name: newStepName,
          description: newStepDescription,
          step_order: newStepOrder ? Number(newStepOrder) : undefined,
          is_mandatory: newMandatory,
          requires_approval: newRequiresApproval,
          requires_attachment: newRequiresAttachment,
        },
      });
      notify({ kind: 'success', title: 'Step added' });
      setNewStepName('');
      setNewStepDescription('');
      setNewStepOrder('');
      setNewMandatory(true);
      setNewRequiresApproval(false);
      setNewRequiresAttachment(false);
      if (await navigateToPhaseForStep(created.step_template_id)) return;
      load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function deleteStepFromPhase(stepTemplateId: string, stepName: string) {
    if (!window.confirm(`Delete step "${stepName}" from this phase template?`)) return;

    try {
      await apiRequest({ path: `/step-templates/${encodeURIComponent(stepTemplateId)}`, method: 'DELETE', userId });
      notify({ kind: 'success', title: 'Step template deleted' });
      await reloadAfterStepTemplateMutation();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function reuseStep(event: FormEvent) {
    event.preventDefault();
    try {
      const created = await apiRequest<TemplateTask>({
        path: `/phase-templates/${phase_template_id}/steps/reuse`,
        method: 'POST',
        userId,
        body: {
          source_step_definition_id: sourceStepTemplateId,
          step_order: reuseOrder ? Number(reuseOrder) : undefined,
        },
      });
      notify({ kind: 'success', title: 'Step reused' });
      setReuseOrder('');
      if (await navigateToPhaseForStep(created.step_template_id)) return;
      load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  if (loading) return <LoadingState label="Loading phase details..." />;

  if (!phaseMeta || !phaseDetail) {
    return (
      <article className="card blocked">
        <h3>Phase details unavailable</h3>
        <p className="muted">Could not derive phase details from catalog and parent template.</p>
      </article>
    );
  }

  return (
    <section className="stack">
      <AdminPageIntro
        label="Phase Detail"
        title={phaseDetail.name}
        description={phaseDetail.description ? `${phaseDetail.description} · Template: ${phaseMeta.template_name}` : `Template: ${phaseMeta.template_name}`}
        actions={(
          <>
            <Link href={`${workspaceBase}/phases`} className="button button-secondary">Back</Link>
          </>
        )}
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>step count</span>
              <strong>{phaseDetail.tasks.length}</strong>
              <span>reusable steps inside this phase</span>
            </div>
            <div className="workspace-metric-chip">
              <span>phase order</span>
              <strong>{phaseDetail.phase_order}</strong>
              <span>current sequence in the parent template</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section">
        <div className="workspace-section-header">
          <div className="workspace-section-heading">
            <h3>Edit Phase Template</h3>
            <p className="workspace-section-copy">
              Update reusable phase metadata here before reordering or adding more steps below.
            </p>
          </div>
        </div>
        <form className="grid-2" onSubmit={updatePhase}>
          <label className="field"><span>Name</span><input value={newName} onChange={(e) => setNewName(e.target.value)} /></label>
          <label className="field"><span>phase_order</span><input type="number" min={1} value={newPhaseOrder} onChange={(e) => setNewPhaseOrder(e.target.value)} /></label>
          <label className="field span-2"><span>Description</span><textarea rows={3} value={newDescription} onChange={(e) => setNewDescription(e.target.value)} /></label>
          <div className="inline-actions span-2">
            <button className="button button-primary" type="submit">Save Phase</button>
            <button className="button button-ghost" type="button" onClick={deletePhase}>Delete Phase</button>
          </div>
        </form>
      </article>

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div className="workspace-section-heading">
            <h3>Steps in Phase</h3>
            <p className="workspace-section-copy">
              Reorder reusable steps here, then save once the sequence matches the intended workflow.
            </p>
          </div>
          <button className="button button-primary" type="button" onClick={reorderSteps}>Save Step Order</button>
        </div>
        {orderedSteps.length === 0 ? <EmptyState label="No steps in this phase." /> : orderedSteps.map((step, index) => (
          <div key={step.step_template_id} className="list-row">
            <div>
              <div className="inline-actions">
              <p className="row-title">{index + 1}. {step.name}</p>
                {step.is_mandatory ? <AdminStatusPill value="mandatory" /> : null}
                {step.requires_approval ? <AdminStatusPill value="approval" /> : null}
                {step.requires_attachment ? <AdminStatusPill value="attachment" /> : null}
              </div>
              {step.description ? <p className="muted">{step.description}</p> : null}
              <p className="muted">step_order: {step.step_order} · mandatory: {String(step.is_mandatory)}</p>
            </div>
            <div className="inline-actions">
              <button className="button button-ghost" type="button" onClick={() => moveStep(index, -1)}>Up</button>
              <button className="button button-ghost" type="button" onClick={() => moveStep(index, 1)}>Down</button>
              <Link href={`${workspaceBase}/steps/${encodeURIComponent(step.step_template_id)}`} className="button button-ghost">Details</Link>
              <button className="button button-ghost" type="button" onClick={() => deleteStepFromPhase(step.step_template_id, step.name)}>Delete</button>
            </div>
          </div>
        ))}
      </article>

      <article className="card workspace-section">
        <div className="workspace-section-header">
          <div className="workspace-section-heading">
            <h3>Add Step</h3>
            <p className="workspace-section-copy">
              Add a brand-new reusable step directly into this phase template.
            </p>
          </div>
        </div>
        <form className="stack" onSubmit={addStep}>
          <div className="grid-2">
            <label className="field"><span>Name *</span><input required value={newStepName} onChange={(e) => setNewStepName(e.target.value)} /></label>
            <label className="field"><span>step_order (optional)</span><input type="number" min={1} value={newStepOrder} onChange={(e) => setNewStepOrder(e.target.value)} /></label>
          </div>
          <label className="field"><span>Description</span><textarea rows={3} value={newStepDescription} onChange={(e) => setNewStepDescription(e.target.value)} /></label>
          <div className="checkbox-row">
            <label><input type="checkbox" checked={newMandatory} onChange={(e) => setNewMandatory(e.target.checked)} /> Mandatory</label>
            <label><input type="checkbox" checked={newRequiresApproval} onChange={(e) => setNewRequiresApproval(e.target.checked)} /> Requires Approval</label>
            <label><input type="checkbox" checked={newRequiresAttachment} onChange={(e) => setNewRequiresAttachment(e.target.checked)} /> Requires Attachment</label>
          </div>
          <button className="button button-primary" type="submit">Add Step</button>
        </form>
      </article>

      <article className="card workspace-section">
        <div className="workspace-section-header">
          <div className="workspace-section-heading">
            <h3>Reuse Step</h3>
            <p className="workspace-section-copy">
              Pull an existing step from the catalog when the behavior already exists elsewhere.
            </p>
          </div>
        </div>
        <form className="grid-2" onSubmit={reuseStep}>
          <label className="field"><span>Reusable step source</span><select required value={sourceStepTemplateId} onChange={(e) => setSourceStepTemplateId(e.target.value)}><option value="">Select source step</option>{stepCatalog.map((item) => <option key={item.step_template_id} value={item.step_template_id}>{item.template_name} · {item.phase_name} · {item.step_order}. {item.name}</option>)}</select></label>
          <label className="field"><span>step_order (optional)</span><input type="number" min={1} value={reuseOrder} onChange={(e) => setReuseOrder(e.target.value)} /></label>
          <div className="inline-actions"><button className="button button-primary" type="submit">Reuse Step</button></div>
        </form>
      </article>
    </section>
  );
}
