'use client';

import Link from 'next/link';
import { FormEvent, Fragment, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';

import { AdminPageIntro, AdminStatusPill } from '../../../../components/admin/admin-primitives';
import TemplateTaskEditor from '../../../../components/admin/template-task-editor';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import CopyIdButton from '../../../../components/ui/copy-id-button';
import Modal from '../../../../components/ui/modal';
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

function normalizeTemplateLookup(value?: string | null) {
  return (value || '').trim().toLowerCase();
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
  const { template_id } = useParams<{ template_id: string }>();
  const templateLookup = decodeURIComponent(template_id);
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [template, setTemplate] = useState<OnboardingTemplate | null>(null);
  const [phaseCatalog, setPhaseCatalog] = useState<PhaseTemplate[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [selectedPhaseId, setSelectedPhaseId] = useState<string | null>(null);

  const [newPhaseName, setNewPhaseName] = useState('');
  const [newPhaseOrder, setNewPhaseOrder] = useState('');
  const [newPhaseTasks, setNewPhaseTasks] = useState<CreateTemplateTaskPayload[]>(
    defaultPhaseTasks(),
  );

  const [sourcePhaseTemplateId, setSourcePhaseTemplateId] = useState('');
  const [reusePhaseOrder, setReusePhaseOrder] = useState('');

  const [phaseOrderIds, setPhaseOrderIds] = useState<string[]>([]);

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
          router.replace(`/admin/templates/${encodeURIComponent(detail.value.canonicalLookup)}`);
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
            <Link href="/admin/templates" className="button button-secondary">Back</Link>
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
                <strong>Click a phase to preview</strong>
              </div>
            </div>
            <button type="button" className="button button-primary" onClick={savePhaseOrder}>Save Phase Order</button>
          </div>
        </div>
        {orderedPhases.length === 0 ? <EmptyState label="No phases in this template." /> : (
          <>
            <div className="template-flow-scroll" role="region" aria-label={`${template.name} phase flow`}>
              <div className="template-flow-track">
                {orderedPhases.map((phase, index) => {
                  const summary = summarizePhase(phase);
                  const previewTasks = phase.tasks.slice(0, 3);

                  return (
                    <Fragment key={phase.phase_template_id}>
                      <article className="panel subtle template-flow-node">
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

                            <div className="template-flow-node-copy">
                              <p className="template-flow-node-kicker">Flow Segment {index + 1}</p>
                              <h4 className="template-flow-node-title">{phase.name}</h4>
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
                              <Link href={`/admin/phases/${phase.phase_template_id}`} className="button button-ghost">
                                Open Phase
                              </Link>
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
              Scroll sideways if the flow grows beyond the viewport. The preview cards stay compact while the modal holds the full step list for each phase.
            </p>
          </>
        )}
      </article>

      <div className="workspace-split-grid">
        <article className="card workspace-section">
          <div className="workspace-section-header">
            <div className="workspace-section-heading">
              <h3>Add Phase</h3>
              <p className="workspace-section-copy">
                Create a new phase block with its initial task set directly inside this template.
              </p>
            </div>
          </div>
          <form className="stack" onSubmit={addPhase}>
            <div className="grid-2">
              <label className="field"><span>Name *</span><input required value={newPhaseName} onChange={(e) => setNewPhaseName(e.target.value)} /></label>
              <label className="field"><span>phase_order (optional)</span><input type="number" min={1} value={newPhaseOrder} onChange={(e) => setNewPhaseOrder(e.target.value)} /></label>
            </div>
            <TemplateTaskEditor tasks={newPhaseTasks} onChange={setNewPhaseTasks} prefix="add-phase" />
            <button className="button button-primary" type="submit">Add Phase</button>
          </form>
        </article>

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
            Review the task sequence for this phase, then use <strong>More Info</strong> to open the existing reusable phase detail page.
          </>
        ) : undefined}
        onClose={() => setSelectedPhaseId(null)}
      >
        {selectedPhase && selectedPhaseSummary ? (
          <div className="stack-sm">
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
                <p className="muted">Add steps from the phase detail page when you are ready to expand this part of the flow.</p>
              </div>
            ) : (
              <div className="template-phase-step-list">
                {selectedPhase.tasks.map((task) => (
                  <div key={task.step_template_id} className="list-row template-phase-step-row">
                    <div className="template-phase-step-copy">
                      <p className="template-phase-step-title">{task.step_order}. {task.name}</p>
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
                    <CopyIdButton value={task.step_template_id} />
                  </div>
                ))}
              </div>
            )}

            <div className="inline-actions modal-actions">
              <CopyIdButton value={selectedPhase.phase_template_id} />
              <Link
                href={`/admin/phases/${selectedPhase.phase_template_id}`}
                className="button button-primary"
                onClick={() => setSelectedPhaseId(null)}
              >
                More Info
              </Link>
            </div>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
