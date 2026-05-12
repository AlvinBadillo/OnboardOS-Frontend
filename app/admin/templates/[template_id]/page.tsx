'use client';

import Link from 'next/link';
import { DragEvent, FormEvent, Fragment, useEffect, useMemo, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';

import { AdminPageIntro, AdminStatusPill } from '../../../../components/admin/admin-primitives';
import TemplateTaskEditor from '../../../../components/admin/template-task-editor';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import CopyIdButton from '../../../../components/ui/copy-id-button';
import Modal from '../../../../components/ui/modal';
import { EmptyState, LoadingState } from '../../../../components/ui/page-states';
import { apiRequest, getTemplatePublishValidationIssues, normalizeErrorMessage } from '../../../../lib/api';
import {
  CreateStepPayload,
  CreateTemplateTaskPayload,
  OnboardingTemplate,
  PhaseTemplate,
  TemplatePhase,
  TemplatePublishValidationIssue,
  UpdateOnboardingTemplatePayload,
} from '../../../../types';

const defaultPhaseTasks = (): CreateTemplateTaskPayload[] => [
  {
    name: '',
    description: '',
    is_mandatory: true,
    requires_approval: false,
    requires_attachment: false,
  },
];

const defaultStepDraft = (): CreateStepPayload => ({
  name: '',
  description: '',
  is_mandatory: true,
  requires_approval: false,
  requires_attachment: false,
});

type PhaseDropTarget = {
  phaseId: string;
  placement: 'before' | 'after';
};

function normalizeTemplateLookup(value?: string | null) {
  return (value || '').trim().toLowerCase();
}

function reorderPhaseIds(
  ids: string[],
  sourceId: string,
  targetId: string,
  placement: 'before' | 'after',
) {
  if (sourceId === targetId) return ids;

  const next = ids.filter((id) => id !== sourceId);
  const targetIndex = next.indexOf(targetId);

  if (targetIndex === -1) return ids;

  next.splice(targetIndex + (placement === 'after' ? 1 : 0), 0, sourceId);
  return next;
}

function summarizePhase(phase: TemplatePhase) {
  const mandatorySteps = phase.tasks.filter((task) => task.is_mandatory).length;
  const approvalSteps = phase.tasks.filter((task) => task.requires_approval).length;
  const attachmentSteps = phase.tasks.filter((task) => task.requires_attachment).length;

  return {
    totalSteps: phase.tasks.length,
    mandatorySteps,
    approvalSteps,
    attachmentSteps,
  };
}

export default function TemplateDetailPage() {
  const router = useRouter();
  const pathname = usePathname();
  const { template_id } = useParams<{ template_id: string }>();
  const templateLookup = decodeURIComponent(template_id);
  const { userId } = useDevUser();
  const { notify } = useToast();
  const workspaceBase = pathname.startsWith('/onboarding-manager') ? '/onboarding-manager' : '/admin';

  const [loading, setLoading] = useState(true);
  const [template, setTemplate] = useState<OnboardingTemplate | null>(null);
  const [phaseCatalog, setPhaseCatalog] = useState<PhaseTemplate[]>([]);
  const [templateName, setTemplateName] = useState('');
  const [templateCategory, setTemplateCategory] = useState('');
  const [metadataEditorOpen, setMetadataEditorOpen] = useState(false);
  const [savingTemplateMetadata, setSavingTemplateMetadata] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishValidationErrors, setPublishValidationErrors] = useState<TemplatePublishValidationIssue[]>([]);
  const [selectedPhaseId, setSelectedPhaseId] = useState<string | null>(null);

  const [phaseComposerOpen, setPhaseComposerOpen] = useState(false);
  const [newPhaseName, setNewPhaseName] = useState('');
  const [newPhaseDescription, setNewPhaseDescription] = useState('');
  const [newPhaseOrder, setNewPhaseOrder] = useState('');
  const [newPhaseTasks, setNewPhaseTasks] = useState<CreateTemplateTaskPayload[]>(
    defaultPhaseTasks(),
  );

  const [sourcePhaseTemplateId, setSourcePhaseTemplateId] = useState('');
  const [reusePhaseOrder, setReusePhaseOrder] = useState('');

  const [phaseOrderIds, setPhaseOrderIds] = useState<string[]>([]);
  const [draggingPhaseId, setDraggingPhaseId] = useState<string | null>(null);
  const [phaseDropTarget, setPhaseDropTarget] = useState<PhaseDropTarget | null>(null);

  const [stepComposerOpen, setStepComposerOpen] = useState(false);
  const [stepPhaseId, setStepPhaseId] = useState('');
  const [stepOrder, setStepOrder] = useState('');
  const [stepDraft, setStepDraft] = useState<CreateStepPayload>(defaultStepDraft());

  async function resolveTemplateDetail(lookup: string) {
    const directPath = `/onboarding-templates/${encodeURIComponent(lookup)}`;

    try {
      const detail = await apiRequest<OnboardingTemplate>({ path: directPath, userId });
      return { detail, canonicalLookup: detail.template_id };
    } catch (error) {
      const normalizedLookup = normalizeTemplateLookup(lookup);
      if (!normalizedLookup) throw error;

      const candidates = await apiRequest<OnboardingTemplate[]>({
        path: '/onboarding-templates',
        userId,
        query: { search: lookup, limit: 25, offset: 0 },
      });

      const match = candidates.find((item) => {
        const values = [item.template_id, item.template_name, item.name];
        return values.some((value) => normalizeTemplateLookup(value) === normalizedLookup);
      });

      if (!match) throw error;

      const detail = await apiRequest<OnboardingTemplate>({
        path: `/onboarding-templates/${encodeURIComponent(match.template_id)}`,
        userId,
      });

      return { detail, canonicalLookup: match.template_id };
    }
  }

  function syncTemplate(detail: OnboardingTemplate) {
    setTemplate(detail);
    setPhaseOrderIds(detail.phases.map((phase) => phase.phase_template_id));
    setSelectedPhaseId((current) => {
      if (!current) return null;
      return detail.phases.some((phase) => phase.phase_template_id === current) ? current : null;
    });
  }

  async function loadTemplate(lookup = template?.template_id || templateLookup) {
    try {
      const resolved = await resolveTemplateDetail(lookup);
      syncTemplate(resolved.detail);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
      setTemplate(null);
      setPhaseOrderIds([]);
    }
  }

  useEffect(() => {
    async function load() {
      setLoading(true);
      setSelectedPhaseId(null);

      const [detail, catalog] = await Promise.allSettled([
        resolveTemplateDetail(templateLookup),
        apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId }),
      ]);

      if (detail.status === 'fulfilled') {
        syncTemplate(detail.value.detail);
        if (detail.value.canonicalLookup !== templateLookup) {
          router.replace(`${workspaceBase}/templates/${encodeURIComponent(detail.value.canonicalLookup)}`);
        }
      } else {
        const msg = normalizeErrorMessage(detail.reason);
        notify({ kind: 'error', title: msg.title, description: msg.description });
        setTemplate(null);
        setPhaseOrderIds([]);
      }

      if (catalog.status === 'fulfilled') {
        setPhaseCatalog(catalog.value);
      }

      setLoading(false);
    }

    load();
  }, [templateLookup, userId, notify, router]);

  useEffect(() => {
    resetTemplateMetadataForm();
  }, [template]);

  const orderedPhases: TemplatePhase[] = useMemo(() => {
    if (!template) return [];
    const byId = new Map(template.phases.map((phase) => [phase.phase_template_id, phase]));
    return phaseOrderIds.map((id) => byId.get(id)).filter(Boolean) as TemplatePhase[];
  }, [template, phaseOrderIds]);
  const totalTaskCount = useMemo(
    () => orderedPhases.reduce((sum, phase) => sum + phase.tasks.length, 0),
    [orderedPhases],
  );
  const selectedPhase = useMemo(
    () => orderedPhases.find((phase) => phase.phase_template_id === selectedPhaseId) || null,
    [orderedPhases, selectedPhaseId],
  );
  const selectedPhasePosition = useMemo(
    () =>
      selectedPhase
        ? orderedPhases.findIndex((phase) => phase.phase_template_id === selectedPhase.phase_template_id) + 1
        : 0,
    [orderedPhases, selectedPhase],
  );
  const selectedPhaseSummary = useMemo(
    () => (selectedPhase ? summarizePhase(selectedPhase) : null),
    [selectedPhase],
  );
  const stepTargetPhase = useMemo(
    () => orderedPhases.find((phase) => phase.phase_template_id === stepPhaseId) || null,
    [orderedPhases, stepPhaseId],
  );

  useEffect(() => {
    if (!orderedPhases.length) {
      setStepPhaseId('');
      return;
    }

    setStepPhaseId((current) => (
      current && orderedPhases.some((phase) => phase.phase_template_id === current)
        ? current
        : orderedPhases[0].phase_template_id
    ));
  }, [orderedPhases]);

  function movePhase(index: number, delta: number) {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= phaseOrderIds.length) return;

    const copy = [...phaseOrderIds];
    const temp = copy[index];
    copy[index] = copy[nextIndex];
    copy[nextIndex] = temp;
    setPhaseOrderIds(copy);
  }

  function resolvePhaseDropPlacement(event: DragEvent<HTMLElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.clientX - bounds.left < bounds.width / 2 ? 'before' : 'after';
  }

  function handlePhaseDragStart(event: DragEvent<HTMLElement>, phaseId: string) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', phaseId);
    setDraggingPhaseId(phaseId);
  }

  function handlePhaseDragOver(event: DragEvent<HTMLElement>, phaseId: string) {
    if (!draggingPhaseId || draggingPhaseId === phaseId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setPhaseDropTarget({ phaseId, placement: resolvePhaseDropPlacement(event) });
  }

  function handlePhaseDrop(event: DragEvent<HTMLElement>, phaseId: string) {
    if (!draggingPhaseId) return;
    event.preventDefault();

    const next = reorderPhaseIds(
      phaseOrderIds,
      draggingPhaseId,
      phaseId,
      resolvePhaseDropPlacement(event),
    );
    setPhaseOrderIds(next);
    setDraggingPhaseId(null);
    setPhaseDropTarget(null);
  }

  function handlePhaseDragEnd() {
    setDraggingPhaseId(null);
    setPhaseDropTarget(null);
  }

  function resetStepComposer(nextPhaseId = stepPhaseId) {
    setStepPhaseId(nextPhaseId);
    setStepOrder('');
    setStepDraft(defaultStepDraft());
  }

  function resetTemplateMetadataForm(nextTemplate = template) {
    if (!nextTemplate) {
      setTemplateName('');
      setTemplateCategory('');
      return;
    }

    setTemplateName(nextTemplate.name);
    setTemplateCategory(nextTemplate.category || 'general');
  }

  function openMetadataEditor() {
    resetTemplateMetadataForm();
    setMetadataEditorOpen(true);
  }

  function closeMetadataEditor() {
    resetTemplateMetadataForm();
    setMetadataEditorOpen(false);
  }

  function openStepComposer(phaseId?: string) {
    const nextPhaseId = phaseId || selectedPhase?.phase_template_id || orderedPhases[0]?.phase_template_id || '';

    if (!nextPhaseId) {
      notify({
        kind: 'info',
        title: 'Phase required',
        description: 'Add or reuse a phase before creating a step from template detail.',
      });
      return;
    }

    setStepPhaseId(nextPhaseId);
    setStepComposerOpen(true);
  }

  function closePhaseComposer() {
    setPhaseComposerOpen(false);
    setNewPhaseName('');
    setNewPhaseDescription('');
    setNewPhaseOrder('');
    setNewPhaseTasks(defaultPhaseTasks());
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
      await loadTemplate();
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
          description: newPhaseDescription,
          phase_order: newPhaseOrder ? Number(newPhaseOrder) : undefined,
          tasks: newPhaseTasks,
        },
      });
      notify({ kind: 'success', title: 'Phase added' });
      closePhaseComposer();
      await loadTemplate();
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
          source_phase_definition_id: sourcePhaseTemplateId,
          phase_order: reusePhaseOrder ? Number(reusePhaseOrder) : undefined,
        },
      });
      notify({ kind: 'success', title: 'Phase reused' });
      setReusePhaseOrder('');
      await loadTemplate();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function deletePhaseFromTemplateDetail(phaseTemplateId: string, phaseName: string) {
    if (!window.confirm(`Delete phase "${phaseName}" from this template? This also removes its child step templates.`)) return;

    try {
      await apiRequest({
        path: `/phase-templates/${encodeURIComponent(phaseTemplateId)}`,
        method: 'DELETE',
        userId,
      });
      notify({ kind: 'success', title: 'Phase template deleted' });
      setSelectedPhaseId(null);
      await loadTemplate();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function addStepFromTemplateDetail(event: FormEvent) {
    event.preventDefault();

    if (!stepPhaseId) {
      notify({ kind: 'info', title: 'Phase required', description: 'Choose a phase before creating a step.' });
      return;
    }

    try {
      await apiRequest({
        path: `/phase-templates/${encodeURIComponent(stepPhaseId)}/steps`,
        method: 'POST',
        userId,
        body: {
          ...stepDraft,
          step_order: stepOrder ? Number(stepOrder) : undefined,
        },
      });
      notify({
        kind: 'success',
        title: 'Step added',
        description: stepTargetPhase ? `${stepDraft.name} added to ${stepTargetPhase.name}.` : undefined,
      });
      setStepComposerOpen(false);
      resetStepComposer(stepPhaseId);
      await loadTemplate();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function deleteStepFromTemplateDetail(stepTemplateId: string, stepName: string) {
    if (!window.confirm(`Delete step "${stepName}" from this phase template?`)) return;

    try {
      await apiRequest({
        path: `/step-templates/${encodeURIComponent(stepTemplateId)}`,
        method: 'DELETE',
        userId,
      });
      notify({ kind: 'success', title: 'Step template deleted' });
      await loadTemplate();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function saveTemplateMetadata(event: FormEvent) {
    event.preventDefault();
    if (!template) return;

    setSavingTemplateMetadata(true);
    const originalTemplateID = template.template_id;

    try {
      const body: UpdateOnboardingTemplatePayload = {
        name: templateName,
        category: templateCategory,
      };
      const updated = await apiRequest<OnboardingTemplate>({
        path: `/onboarding-templates/${encodeURIComponent(originalTemplateID)}`,
        method: 'PATCH',
        userId,
        body,
      });
      syncTemplate(updated);
      resetTemplateMetadataForm(updated);
      setMetadataEditorOpen(false);

      const clonedIntoDraft = updated.template_id !== originalTemplateID;
      if (clonedIntoDraft) {
        router.replace(`${workspaceBase}/templates/${encodeURIComponent(updated.template_id)}`);
      }

      notify({
        kind: 'success',
        title: 'Template updated',
        description: clonedIntoDraft
          ? `Published changes were saved to draft version ${updated.version}.`
          : `${updated.name} metadata saved.`,
      });
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setSavingTemplateMetadata(false);
    }
  }

  async function publishTemplate() {
    if (!template) return;
    const encodedTemplateID = encodeURIComponent(template.template_id);
    setPublishing(true);
    setPublishValidationErrors([]);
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
      const validationIssues = getTemplatePublishValidationIssues(error);
      if (validationIssues.length > 0) {
        setPublishValidationErrors(validationIssues);
      }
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
      <AdminPageIntro
        label="Template Detail"
        title={(
          <>
            {template.name}{' '}
            <span className="dashboard-gradient-text">Flow</span>
          </>
        )}
        description={(
          <>
            Version {template.version} · status: {(template.status || 'draft')} · category: {(template.category || 'general')}
          </>
        )}
        actions={(
          <>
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
            <Link href={`${workspaceBase}/templates`} className="button button-secondary">Back</Link>
          </>
        )}
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>phases</span>
              <strong>{template.phases.length}</strong>
              <span>ordered blocks in this template</span>
            </div>
            <div className="workspace-metric-chip">
              <span>steps</span>
              <strong>{totalTaskCount}</strong>
              <span>tasks distributed across the full onboarding path</span>
            </div>
            <div className="workspace-metric-chip">
              <span>status</span>
              <strong>{(template.status || 'draft').toLowerCase() === 'published' ? 'Live' : 'Draft'}</strong>
              <span>publish when the structure is ready for clients</span>
            </div>
          </>
        )}
      />

      {publishValidationErrors.length > 0 ? (
        <article className="card blocked">
          <h3>Publish blocked</h3>
          <ul>
            {publishValidationErrors.map((issue) => (
              <li key={`${issue.field}-${issue.code}`}>{issue.message}</li>
            ))}
          </ul>
        </article>
      ) : null}

      <article className="card workspace-section">
        <div className="workspace-section-header">
          <div className="workspace-section-heading">
            <h3>Template Metadata</h3>
            <p className="workspace-section-copy">
              Review the current reusable template name and category here. Published templates are cloned into a new draft version before changes are saved.
            </p>
          </div>
          <button type="button" className="button button-ghost button-compact" onClick={openMetadataEditor}>
            Edit
          </button>
        </div>
        <div className="workspace-detail-grid template-metadata-grid">
          <div className="panel subtle template-metadata-item">
            <span>Name</span>
            <strong>{template.name}</strong>
            <p className="muted">Visible across template lists, detail pages, and template selection flows.</p>
          </div>
          <div className="panel subtle template-metadata-item">
            <span>Category</span>
            <strong>{template.category || 'general'}</strong>
            <p className="muted">Used to group or classify reusable onboarding flows at the template level.</p>
          </div>
        </div>
      </article>

      <article className="card workspace-section template-flow-stage">
        <div className="inline-actions spread template-flow-stage-header">
          <div className="workspace-section-heading">
            <h3>Phases and Tasks</h3>
            <p className="workspace-section-copy">
              Follow the onboarding path from left to right. Click any phase to preview its steps, then open the reusable phase page when you need deeper edits.
            </p>
          </div>
          <div className="template-flow-stage-actions">
            <div className="template-flow-overview">
              <div className="template-flow-overview-pill">
                <span>Flow Length</span>
                <strong>{orderedPhases.length} phases</strong>
              </div>
              <div className="template-flow-overview-pill">
                <span>Total Steps</span>
                <strong>{totalTaskCount}</strong>
              </div>
              <div className="template-flow-overview-pill">
                <span>Interaction</span>
                <strong>Preview or drag to reorder</strong>
              </div>
            </div>
            <div className="inline-actions template-flow-stage-buttons">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setPhaseComposerOpen(true)}
              >
                Create Phase
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => openStepComposer()}
                disabled={orderedPhases.length === 0}
              >
                Create Step
              </button>
              <button type="button" className="button button-primary" onClick={savePhaseOrder}>Save Phase Order</button>
            </div>
          </div>
        </div>
        {orderedPhases.length === 0 ? <EmptyState label="No phases in this template." /> : (
          <>
            <div className="template-flow-scroll" role="region" aria-label={`${template.name} phase flow`}>
              <div className="template-flow-track">
                {orderedPhases.map((phase, index) => {
                  const summary = summarizePhase(phase);
                  const previewTasks = phase.tasks.slice(0, 3);
                  const isDragging = draggingPhaseId === phase.phase_template_id;
                  const isDropBefore = phaseDropTarget?.phaseId === phase.phase_template_id && phaseDropTarget.placement === 'before';
                  const isDropAfter = phaseDropTarget?.phaseId === phase.phase_template_id && phaseDropTarget.placement === 'after';

                  return (
                    <Fragment key={phase.phase_template_id}>
                      <article
                        className={`panel subtle template-flow-node${isDragging ? ' is-dragging' : ''}${isDropBefore ? ' is-drop-before' : ''}${isDropAfter ? ' is-drop-after' : ''}`}
                        data-phase-id={phase.phase_template_id}
                        draggable
                        aria-grabbed={isDragging}
                        onDragStart={(event) => handlePhaseDragStart(event, phase.phase_template_id)}
                        onDragOver={(event) => handlePhaseDragOver(event, phase.phase_template_id)}
                        onDrop={(event) => handlePhaseDrop(event, phase.phase_template_id)}
                        onDragEnd={handlePhaseDragEnd}
                      >
                        <div className="template-flow-node-shell">
                          <button
                            type="button"
                            className="template-flow-node-trigger"
                            aria-label={`Preview phase ${phase.name}`}
                            onClick={() => setSelectedPhaseId(phase.phase_template_id)}
                          >
                            <div className="template-flow-node-top">
                              <span className="template-flow-node-order">{String(index + 1).padStart(2, '0')}</span>
                              <span className="template-flow-node-preview-link">Preview Phase</span>
                            </div>

                            <p className="template-flow-node-drag-hint">Drag card to reposition</p>

                            <div className="template-flow-node-copy">
                              <p className="template-flow-node-kicker">Flow Segment {index + 1}</p>
                              <h4 className="template-flow-node-title">{phase.name}</h4>
                              {phase.description ? (
                                <p className="template-flow-node-description">{phase.description}</p>
                              ) : null}
                              <p className="template-flow-node-description">
                                {summary.totalSteps} steps · {summary.mandatorySteps} mandatory · {summary.approvalSteps} approvals · {summary.attachmentSteps} attachments
                              </p>
                            </div>

                            <div className="template-flow-node-stats" aria-hidden="true">
                              <div>
                                <span>Sequence</span>
                                <strong>{index + 1}</strong>
                              </div>
                              <div>
                                <span>Steps</span>
                                <strong>{summary.totalSteps}</strong>
                              </div>
                              <div>
                                <span>Approvals</span>
                                <strong>{summary.approvalSteps}</strong>
                              </div>
                            </div>

                            <div className="template-flow-preview-list">
                              {previewTasks.map((task) => (
                                <div key={task.step_template_id} className="template-flow-preview-item">
                                  <span className="template-flow-preview-order">{task.step_order}</span>
                                  <span className="template-flow-preview-name">{task.name}</span>
                                </div>
                              ))}
                              {phase.tasks.length > previewTasks.length ? (
                                <p className="template-flow-preview-more">
                                  +{phase.tasks.length - previewTasks.length} more steps inside this phase
                                </p>
                              ) : null}
                            </div>
                          </button>

                          <div className="template-flow-node-footer">
                            <div className="inline-actions">
                              <button
                                type="button"
                                className="button button-ghost"
                                onClick={() => movePhase(index, -1)}
                                disabled={index === 0}
                              >
                                Up
                              </button>
                              <button
                                type="button"
                                className="button button-ghost"
                                onClick={() => movePhase(index, 1)}
                                disabled={index === orderedPhases.length - 1}
                              >
                                Down
                              </button>
                            </div>
                            <div className="inline-actions">
                              <CopyIdButton value={phase.phase_template_id} />
                              <Link href={`${workspaceBase}/phases/${phase.phase_template_id}`} className="button button-ghost">
                                Open Phase
                              </Link>
                              <button
                                type="button"
                                className="button button-ghost"
                                onClick={() => deletePhaseFromTemplateDetail(phase.phase_template_id, phase.name)}
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>

                      {index < orderedPhases.length - 1 ? (
                        <div className="template-flow-connector" aria-hidden="true">
                          <span className="template-flow-connector-line" />
                          <span className="template-flow-connector-pill">handoff</span>
                        </div>
                      ) : null}
                    </Fragment>
                  );
                })}

                <div className="template-flow-finish" aria-hidden="true">
                  <span>Launch Point</span>
                  <strong>Client Ready</strong>
                </div>
              </div>
            </div>

            <p className="workspace-note template-flow-note">
              Scroll sideways if the flow grows beyond the viewport. Drag any phase card into a new slot, save the order, and use Create Step when you need to expand a phase without leaving this page.
            </p>
          </>
        )}
      </article>

      <div className="workspace-split-grid">
        <article className="card workspace-section">
          <div className="workspace-section-header">
            <div className="workspace-section-heading">
              <h3>Reuse Phase</h3>
              <p className="workspace-section-copy">
                Pull proven phases from the catalog instead of rebuilding the same structure from scratch.
              </p>
            </div>
          </div>
          <form className="stack" onSubmit={reusePhase}>
            <div className="grid-2">
              <label className="field"><span>source_phase_template_id *</span><select required value={sourcePhaseTemplateId} onChange={(e) => setSourcePhaseTemplateId(e.target.value)}><option value="">Select source</option>{phaseCatalog.map((item) => <option key={item.phase_template_id} value={item.phase_template_id}>{item.template_name} · {item.phase_order}. {item.name}</option>)}</select></label>
              <label className="field"><span>phase_order (optional)</span><input type="number" min={1} value={reusePhaseOrder} onChange={(e) => setReusePhaseOrder(e.target.value)} /></label>
            </div>
            <div className="inline-actions"><button className="button button-primary" type="submit">Reuse Phase</button></div>
          </form>
        </article>
      </div>

      <Modal
        open={Boolean(selectedPhase)}
        title={selectedPhase ? `${selectedPhasePosition}. ${selectedPhase.name}` : 'Phase Preview'}
        description={selectedPhase ? (
          <>
            Review the task sequence for this phase, add more steps here when needed, or use <strong>More Info</strong> to open the reusable phase detail page.
          </>
        ) : undefined}
        onClose={() => setSelectedPhaseId(null)}
      >
        {selectedPhase && selectedPhaseSummary ? (
          <div className="stack-sm">
            {selectedPhase.description ? <p className="muted">{selectedPhase.description}</p> : null}
            <div className="template-phase-modal-grid">
              <div className="workspace-metric-chip">
                <span>flow position</span>
                <strong>{selectedPhasePosition}</strong>
                <span>current sequence slot in this template</span>
              </div>
              <div className="workspace-metric-chip">
                <span>step count</span>
                <strong>{selectedPhaseSummary.totalSteps}</strong>
                <span>actions visible in this phase preview</span>
              </div>
              <div className="workspace-metric-chip">
                <span>requirements</span>
                <strong>{selectedPhaseSummary.mandatorySteps}</strong>
                <span>mandatory steps across this phase</span>
              </div>
            </div>

            {selectedPhase.tasks.length === 0 ? (
              <div className="empty-panel">
                <p className="row-title">No steps in this phase yet.</p>
                <p className="muted">Use Add Step Here or the reusable phase detail page when you are ready to expand this part of the flow.</p>
              </div>
            ) : (
              <div className="template-phase-step-list">
                {selectedPhase.tasks.map((task) => (
                  <div key={task.step_template_id} className="list-row template-phase-step-row">
                    <div className="template-phase-step-copy">
                      <p className="template-phase-step-title">{task.step_order}. {task.name}</p>
                      {task.description ? <p className="muted">{task.description}</p> : null}
                      <div className="inline-actions template-phase-step-meta">
                        {task.is_mandatory ? <AdminStatusPill value="mandatory" /> : null}
                        {task.requires_approval ? <AdminStatusPill value="approval" /> : null}
                        {task.requires_attachment ? <AdminStatusPill value="attachment" /> : null}
                        {!task.is_mandatory && !task.requires_approval && !task.requires_attachment ? (
                          <AdminStatusPill value="draft" />
                        ) : null}
                      </div>
                      <p className="muted">
                        Mandatory {String(task.is_mandatory)} · Approval {String(task.requires_approval)} · Attachment {String(task.requires_attachment)}
                      </p>
                    </div>
                    <div className="inline-actions">
                      <Link
                        href={`${workspaceBase}/steps/${encodeURIComponent(task.step_template_id)}`}
                        className="button button-ghost"
                        onClick={() => setSelectedPhaseId(null)}
                      >
                        Details
                      </Link>
                      <button
                        type="button"
                        className="button button-ghost"
                        onClick={() => deleteStepFromTemplateDetail(task.step_template_id, task.name)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="inline-actions modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  const phaseId = selectedPhase.phase_template_id;
                  setSelectedPhaseId(null);
                  openStepComposer(phaseId);
                }}
              >
                Add Step Here
              </button>
              <CopyIdButton value={selectedPhase.phase_template_id} />
              <button
                type="button"
                className="button button-ghost"
                onClick={() => deletePhaseFromTemplateDetail(selectedPhase.phase_template_id, selectedPhase.name)}
              >
                Delete Phase
              </button>
              <Link
                href={`${workspaceBase}/phases/${selectedPhase.phase_template_id}`}
                className="button button-primary"
                onClick={() => setSelectedPhaseId(null)}
              >
                More Info
              </Link>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={phaseComposerOpen}
        title="Create Phase"
        description="Create a new reusable phase block with its initial task set inside this template."
        onClose={closePhaseComposer}
      >
        <form className="stack" onSubmit={addPhase}>
          <div className="grid-2">
            <label className="field">
              <span>Name *</span>
              <input required value={newPhaseName} onChange={(event) => setNewPhaseName(event.target.value)} />
            </label>
            <label className="field">
              <span>phase_order (optional)</span>
              <input type="number" min={1} value={newPhaseOrder} onChange={(event) => setNewPhaseOrder(event.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Description</span>
            <textarea
              rows={3}
              value={newPhaseDescription}
              onChange={(event) => setNewPhaseDescription(event.target.value)}
            />
          </label>
          <TemplateTaskEditor tasks={newPhaseTasks} onChange={setNewPhaseTasks} prefix="add-phase" />
          <div className="inline-actions modal-actions">
            <button className="button button-secondary" type="button" onClick={closePhaseComposer}>
              Cancel
            </button>
            <button className="button button-primary" type="submit">Add Phase</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={metadataEditorOpen}
        title="Edit Template Metadata"
        description="Adjust the top-level identity fields for this reusable onboarding flow without changing the phase or step structure."
        onClose={closeMetadataEditor}
      >
        <form className="stack-sm template-metadata-editor" onSubmit={saveTemplateMetadata}>
          <div className="panel subtle template-metadata-modal-intro">
            <div className="template-metadata-modal-grid">
              <div className="workspace-metric-chip">
                <span>current version</span>
                <strong>{template?.version ?? '--'}</strong>
                <span>the revision currently loaded in this workspace</span>
              </div>
              <div className="workspace-metric-chip">
                <span>status</span>
                <strong>{(template?.status || 'draft').toLowerCase() === 'published' ? 'Published' : 'Draft'}</strong>
                <span>published changes create a new draft before saving</span>
              </div>
            </div>
            <p className="workspace-note">
              Keep names specific and reusable. Category stays available for grouping templates in admin lists and selection flows.
            </p>
          </div>

          <div className="grid-2">
            <label className="field">
              <span>Template Name</span>
              <input
                value={templateName}
                placeholder="Customer onboarding foundation"
                onChange={(event) => setTemplateName(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Category</span>
              <input
                value={templateCategory}
                placeholder="general"
                onChange={(event) => setTemplateCategory(event.target.value)}
              />
            </label>
          </div>

          <div className="inline-actions modal-actions">
            <button type="button" className="button button-secondary" onClick={closeMetadataEditor}>
              Cancel
            </button>
            <button className="button button-primary" type="submit" disabled={savingTemplateMetadata}>
              {savingTemplateMetadata ? 'Saving...' : 'Save Template'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={stepComposerOpen}
        title="Create Step"
        description="Create a new reusable step inside one of this template’s phases without leaving template detail."
        onClose={() => {
          setStepComposerOpen(false);
          resetStepComposer();
        }}
      >
        <form className="stack" onSubmit={addStepFromTemplateDetail}>
          <div className="grid-2">
            <label className="field">
              <span>Phase *</span>
              <select required value={stepPhaseId} onChange={(event) => setStepPhaseId(event.target.value)}>
                {orderedPhases.map((phase, index) => (
                  <option key={phase.phase_template_id} value={phase.phase_template_id}>
                    {index + 1}. {phase.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>step_order (optional)</span>
              <input type="number" min={1} value={stepOrder} onChange={(event) => setStepOrder(event.target.value)} />
            </label>
          </div>

          <div className="panel subtle stack-sm">
            <div className="workspace-section-heading">
              <h3>New Reusable Step</h3>
              <p className="workspace-section-copy">
                {stepTargetPhase
                  ? `This step will be added to ${stepTargetPhase.name} in the reusable template flow.`
                  : 'Choose a phase to place the new step in the reusable flow.'}
              </p>
            </div>

            <label className="field">
              <span>Step Name *</span>
              <input
                required
                value={stepDraft.name || ''}
                onChange={(event) => setStepDraft({ ...stepDraft, name: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Step Description</span>
              <textarea
                rows={3}
                value={stepDraft.description || ''}
                onChange={(event) => setStepDraft({ ...stepDraft, description: event.target.value })}
              />
            </label>

            <div className="checkbox-row">
              <label>
                <input
                  type="checkbox"
                  checked={stepDraft.is_mandatory ?? true}
                  onChange={(event) => setStepDraft({ ...stepDraft, is_mandatory: event.target.checked })}
                />
                {' '}
                Mandatory
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={stepDraft.requires_approval ?? false}
                  onChange={(event) => setStepDraft({ ...stepDraft, requires_approval: event.target.checked })}
                />
                {' '}
                Requires Approval
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={stepDraft.requires_attachment ?? false}
                  onChange={(event) => setStepDraft({ ...stepDraft, requires_attachment: event.target.checked })}
                />
                {' '}
                Requires Attachment
              </label>
            </div>
          </div>

          <div className="inline-actions modal-actions">
            <button className="button button-primary" type="submit">Add Step</button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
