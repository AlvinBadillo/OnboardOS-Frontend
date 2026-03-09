'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';

import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import CopyIdButton from '../../../components/ui/copy-id-button';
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
  const [editMandatory, setEditMandatory] = useState(true);
  const [editRequiresApproval, setEditRequiresApproval] = useState(false);
  const [editRequiresAttachment, setEditRequiresAttachment] = useState(false);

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

    try {
      await apiRequest({
        path: `/step-templates/${editingId}`,
        method: 'PATCH',
        userId,
        body: {
          name: editName,
          is_mandatory: editMandatory,
          requires_approval: editRequiresApproval,
          requires_attachment: editRequiresAttachment,
        },
      });
      notify({ kind: 'success', title: 'Step template updated' });
      setEditingId('');
      load();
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
      <article className="card">
        <h2>Step Template Catalog</h2>
        <p className="muted">Update reusable tasks and jump to their parent phase when needed.</p>
      </article>

      <article className="card">
        <div className="inline-actions spread">
          <h3>Step Templates ({filtered.length})</h3>
          <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search step/template/phase" />
        </div>

        {loading ? <LoadingState label="Loading step templates..." /> : null}
        {!loading && filtered.length === 0 ? <EmptyState label="No step templates found." /> : null}
        {!loading && filtered.map((item) => (
          <div className="list-row" key={item.step_template_id}>
            <div>
              <p className="row-title">{item.template_name} · {item.phase_name} · {item.step_order}. {item.name}</p>
              <p className="muted">Mandatory {String(item.is_mandatory)} · Approval {String(item.requires_approval)} · Attachment {String(item.requires_attachment)}</p>
            </div>
            <div className="inline-actions">
              <CopyIdButton value={item.step_template_id} />
              <Link href={`/admin/phases/${item.phase_template_id}`} className="button button-ghost">Jump to Phase</Link>
              <button className="button button-ghost" type="button" onClick={() => {
                setEditingId(item.step_template_id);
                setEditName(item.name);
                setEditMandatory(item.is_mandatory);
                setEditRequiresApproval(item.requires_approval);
                setEditRequiresAttachment(item.requires_attachment);
              }}>Edit</button>
              <button className="button button-ghost" type="button" onClick={() => deleteStep(item.step_template_id)}>Delete</button>
            </div>
          </div>
        ))}
      </article>

      {editingId ? (
        <article className="card">
          <h3>Edit Step Template</h3>
          <form className="stack" onSubmit={saveEdit}>
            <label className="field"><span>Name</span><input value={editName} onChange={(e) => setEditName(e.target.value)} /></label>
            <div className="checkbox-row">
              <label><input type="checkbox" checked={editMandatory} onChange={(e) => setEditMandatory(e.target.checked)} /> Mandatory</label>
              <label><input type="checkbox" checked={editRequiresApproval} onChange={(e) => setEditRequiresApproval(e.target.checked)} /> Requires Approval</label>
              <label><input type="checkbox" checked={editRequiresAttachment} onChange={(e) => setEditRequiresAttachment(e.target.checked)} /> Requires Attachment</label>
            </div>
            <div className="inline-actions">
              <button className="button button-primary" type="submit">Save</button>
              <button className="button button-secondary" type="button" onClick={() => setEditingId('')}>Cancel</button>
            </div>
          </form>
        </article>
      ) : null}
    </section>
  );
}
