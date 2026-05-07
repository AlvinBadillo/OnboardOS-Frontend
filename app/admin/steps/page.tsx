'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../components/admin/admin-primitives';
import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import Modal from '../../../components/ui/modal';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import { StepTemplate } from '../../../types';

export default function StepCatalogPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<StepTemplate[]>([]);
  const [search, setSearch] = useState('');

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
      const result = await apiRequest<StepTemplate[]>({ path: '/step-templates', userId });
      setRows(result);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
      setRows([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [userId]);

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
          <div className="list-row" key={item.step_template_id}>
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
              <Link href={`/admin/steps/${encodeURIComponent(item.step_template_id)}`} className="button button-ghost">Details</Link>
              <Link href={`/admin/phases/${item.phase_template_id}`} className="button button-ghost">Jump to Phase</Link>
              <button className="button button-ghost" type="button" onClick={() => openEditor(item)}>Edit</button>
              <button className="button button-ghost" type="button" onClick={() => deleteStep(item.step_template_id)}>Delete</button>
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
    </section>
  );
}
