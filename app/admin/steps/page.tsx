'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { AdminPageIntro, AdminStatusPill } from '../../../components/admin/admin-primitives';
import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import Modal from '../../../components/ui/modal';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import { CreateStepPayload, PhaseTemplate, StepTemplate } from '../../../types';

const defaultStepDraft = (): CreateStepPayload => ({
  name: '',
  description: '',
  is_mandatory: true,
  requires_approval: false,
  requires_attachment: false,
});

export default function StepCatalogPage() {
  const pathname = usePathname();
  const router = useRouter();
  const { userId } = useDevUser();
  const { notify } = useToast();
  const workspaceBase = pathname.startsWith('/onboarding-manager') ? '/onboarding-manager' : '/admin';

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<StepTemplate[]>([]);
  const [phaseCatalog, setPhaseCatalog] = useState<PhaseTemplate[]>([]);
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createPhaseId, setCreatePhaseId] = useState('');
  const [createStepOrder, setCreateStepOrder] = useState('');
  const [createStepDraft, setCreateStepDraft] = useState<CreateStepPayload>(defaultStepDraft());

  const [editingId, setEditingId] = useState('');
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editMandatory, setEditMandatory] = useState(true);
  const [editRequiresApproval, setEditRequiresApproval] = useState(false);
  const [editRequiresAttachment, setEditRequiresAttachment] = useState(false);

  function closeEditor() {
    setEditingId('');
    setEditName('');
    setEditDescription('');
    setEditMandatory(true);
    setEditRequiresApproval(false);
    setEditRequiresAttachment(false);
  }

  function closeCreateModal() {
    setCreateOpen(false);
    setCreateStepOrder('');
    setCreateStepDraft(defaultStepDraft());
  }

  function openEditor(item: StepTemplate) {
    setEditingId(item.step_template_id);
    setEditName(item.name);
    setEditDescription(item.description || '');
    setEditMandatory(item.is_mandatory);
    setEditRequiresApproval(item.requires_approval);
    setEditRequiresAttachment(item.requires_attachment);
  }

  async function load() {
    setLoading(true);
    try {
      const [stepResult, phaseResult] = await Promise.all([
        apiRequest<StepTemplate[]>({ path: '/step-templates', userId }),
        apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId }),
      ]);
      setRows(stepResult);
      setPhaseCatalog(phaseResult);
      setCreatePhaseId((current) => current || phaseResult[0]?.phase_template_id || '');
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
      setRows([]);
      setPhaseCatalog([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [userId]);

  async function createStep(event: FormEvent) {
    event.preventDefault();

    if (!createPhaseId) {
      notify({
        kind: 'info',
        title: 'Phase required',
        description: 'Choose the phase template that should receive this step.',
      });
      return;
    }

    const targetPhase = phaseCatalog.find((phase) => phase.phase_template_id === createPhaseId);

    try {
      await apiRequest({
        path: `/phase-templates/${encodeURIComponent(createPhaseId)}/steps`,
        method: 'POST',
        userId,
        body: {
          ...createStepDraft,
          step_order: createStepOrder ? Number(createStepOrder) : undefined,
        },
      });
      notify({
        kind: 'success',
        title: 'Step added',
        description: targetPhase ? `${createStepDraft.name} added to ${targetPhase.name}.` : undefined,
      });
      closeCreateModal();
      await load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingId) return;
    const name = editName.trim();
    if (!name) {
      notify({ kind: 'info', title: 'Name required', description: 'Enter a step template name before saving.' });
      return;
    }

    try {
      await apiRequest({
        path: `/step-templates/${editingId}`,
        method: 'PATCH',
        userId,
        body: {
          name,
          description: editDescription,
          is_mandatory: editMandatory,
          requires_approval: editRequiresApproval,
          requires_attachment: editRequiresAttachment,
        },
      });
      notify({ kind: 'success', title: 'Step template updated' });
      closeEditor();
      await load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function deleteStep(stepTemplateId: string) {
    if (!window.confirm('Delete this step template?')) return;

    try {
      await apiRequest({
        path: `/step-templates/${stepTemplateId}`,
        method: 'DELETE',
        userId,
      });
      notify({ kind: 'success', title: 'Step template deleted' });
      load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((item) => `${item.template_name} ${item.phase_name} ${item.name}`.toLowerCase().includes(needle));
  }, [rows, search]);

  return (
    <section className="stack">
      <AdminPageIntro
        label="Step Catalog"
        title="Step Template Catalog"
        description="Update reusable tasks and jump to their parent phase when needed."
        metrics={(
          <div className="workspace-metric-chip">
            <span>catalog size</span>
            <strong>{filtered.length}</strong>
            <span>{search ? `filtered by "${search}"` : 'all reusable steps currently loaded'}</span>
          </div>
        )}
        actions={(
          <button className="button button-primary" type="button" onClick={() => setCreateOpen(true)}>
            Create Step
          </button>
        )}
      />

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div className="workspace-section-heading">
            <h3>Step Templates ({filtered.length})</h3>
            <p className="workspace-section-copy">
              Search by step, phase, or parent template and make catalog-level edits in one place.
            </p>
          </div>
          <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search step/template/phase" />
        </div>

        {loading ? <LoadingState label="Loading step templates..." /> : null}
        {!loading && filtered.length === 0 ? <EmptyState label="No step templates found." /> : null}
        {!loading && filtered.map((item) => (
          <div
            className="list-row clickable-row"
            key={item.step_template_id}
            role="link"
            tabIndex={0}
            onClick={() => router.push(`${workspaceBase}/steps/${encodeURIComponent(item.step_template_id)}`)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                router.push(`${workspaceBase}/steps/${encodeURIComponent(item.step_template_id)}`);
              }
            }}
          >
            <div>
              <div className="inline-actions">
                {item.is_mandatory ? <AdminStatusPill value="mandatory" /> : null}
                {item.requires_approval ? <AdminStatusPill value="approval" /> : null}
                {item.requires_attachment ? <AdminStatusPill value="attachment" /> : null}
              </div>
              <p className="row-title">{item.template_name} · {item.phase_name} · {item.step_order}. {item.name}</p>
              {item.description ? <p className="muted">{item.description}</p> : null}
              <p className="muted">Mandatory {String(item.is_mandatory)} · Approval {String(item.requires_approval)} · Attachment {String(item.requires_attachment)}</p>
            </div>
            <div className="inline-actions">
              <Link
                href={`${workspaceBase}/steps/${encodeURIComponent(item.step_template_id)}`}
                className="button button-ghost"
                onClick={(event) => event.stopPropagation()}
              >
                Details
              </Link>
              <Link
                href={`${workspaceBase}/phases/${item.phase_template_id}`}
                className="button button-ghost"
                onClick={(event) => event.stopPropagation()}
              >
                Jump to Phase
              </Link>
              <button className="button button-ghost" type="button" onClick={(event) => {
                event.stopPropagation();
                openEditor(item);
              }}>Edit</button>
              <button className="button button-ghost" type="button" onClick={(event) => {
                event.stopPropagation();
                deleteStep(item.step_template_id);
              }}>Delete</button>
            </div>
          </div>
        ))}
      </article>

      <Modal
        open={Boolean(editingId)}
        title="Edit Step Template"
        description="Adjust the reusable step metadata and the phase catalog will reflect it immediately."
        onClose={closeEditor}
      >
        <form className="stack" onSubmit={saveEdit}>
          <label className="field"><span>Name</span><input required value={editName} onChange={(e) => setEditName(e.target.value)} /></label>
          <label className="field"><span>Description</span><textarea rows={4} value={editDescription} onChange={(e) => setEditDescription(e.target.value)} /></label>
          <div className="checkbox-row">
            <label><input type="checkbox" checked={editMandatory} onChange={(e) => setEditMandatory(e.target.checked)} /> Mandatory</label>
            <label><input type="checkbox" checked={editRequiresApproval} onChange={(e) => setEditRequiresApproval(e.target.checked)} /> Requires Approval</label>
            <label><input type="checkbox" checked={editRequiresAttachment} onChange={(e) => setEditRequiresAttachment(e.target.checked)} /> Requires Attachment</label>
          </div>
          <div className="inline-actions">
            <button className="button button-primary" type="submit">Save</button>
            <button className="button button-secondary" type="button" onClick={closeEditor}>Cancel</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={createOpen}
        title="Create Step"
        description="Create a reusable step inside an existing phase template."
        onClose={closeCreateModal}
      >
        <form className="stack" onSubmit={createStep}>
          <div className="grid-2">
            <label className="field">
              <span>Phase *</span>
              <select required value={createPhaseId} onChange={(event) => setCreatePhaseId(event.target.value)}>
                <option value="">Select phase</option>
                {phaseCatalog.map((phase) => (
                  <option key={phase.phase_template_id} value={phase.phase_template_id}>
                    {phase.template_name} · {phase.phase_order}. {phase.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>step_order (optional)</span>
              <input type="number" min={1} value={createStepOrder} onChange={(event) => setCreateStepOrder(event.target.value)} />
            </label>
          </div>

          <div className="panel subtle stack-sm">
            <div className="workspace-section-heading">
              <h3>New Reusable Step</h3>
              <p className="workspace-section-copy">
                Choose where this task belongs, then define the reusable step metadata.
              </p>
            </div>

            <label className="field">
              <span>Step Name *</span>
              <input
                required
                value={createStepDraft.name || ''}
                onChange={(event) => setCreateStepDraft({ ...createStepDraft, name: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Step Description</span>
              <textarea
                rows={3}
                value={createStepDraft.description || ''}
                onChange={(event) => setCreateStepDraft({ ...createStepDraft, description: event.target.value })}
              />
            </label>

            <div className="checkbox-row">
              <label>
                <input
                  type="checkbox"
                  checked={createStepDraft.is_mandatory ?? true}
                  onChange={(event) => setCreateStepDraft({ ...createStepDraft, is_mandatory: event.target.checked })}
                />
                {' '}
                Mandatory
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={createStepDraft.requires_approval ?? false}
                  onChange={(event) => setCreateStepDraft({ ...createStepDraft, requires_approval: event.target.checked })}
                />
                {' '}
                Requires Approval
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={createStepDraft.requires_attachment ?? false}
                  onChange={(event) => setCreateStepDraft({ ...createStepDraft, requires_attachment: event.target.checked })}
                />
                {' '}
                Requires Attachment
              </label>
            </div>
          </div>

          <div className="inline-actions modal-actions">
            <button className="button button-secondary" type="button" onClick={closeCreateModal}>
              Cancel
            </button>
            <button className="button button-primary" type="submit">Add Step</button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
