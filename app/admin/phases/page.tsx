'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { AdminPageIntro } from '../../../components/admin/admin-primitives';
import TemplateTaskEditor from '../../../components/admin/template-task-editor';
import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import Modal from '../../../components/ui/modal';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import { CreateTemplateTaskPayload, OnboardingTemplate, PhaseTemplate } from '../../../types';

const defaultPhaseTasks = (): CreateTemplateTaskPayload[] => [
  {
    name: '',
    description: '',
    is_mandatory: true,
    requires_approval: false,
    requires_attachment: false,
  },
];

export default function PhaseCatalogPage() {
  const pathname = usePathname();
  const router = useRouter();
  const { userId } = useDevUser();
  const { notify } = useToast();
  const workspaceBase = pathname.startsWith('/onboarding-manager') ? '/onboarding-manager' : '/admin';
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<PhaseTemplate[]>([]);
  const [templates, setTemplates] = useState<OnboardingTemplate[]>([]);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [targetTemplateId, setTargetTemplateId] = useState('');
  const [newPhaseName, setNewPhaseName] = useState('');
  const [newPhaseDescription, setNewPhaseDescription] = useState('');
  const [newPhaseOrder, setNewPhaseOrder] = useState('');
  const [newPhaseTasks, setNewPhaseTasks] = useState<CreateTemplateTaskPayload[]>(defaultPhaseTasks());

  async function load() {
    setLoading(true);
    try {
      const [phaseResult, templateResult] = await Promise.all([
        apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId }),
        apiRequest<OnboardingTemplate[]>({
          path: '/onboarding-templates',
          userId,
          query: { limit: 100, offset: 0 },
        }),
      ]);
      setRows(phaseResult);
      setTemplates(templateResult);
      setTargetTemplateId((current) => current || templateResult[0]?.template_id || '');
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
      setRows([]);
      setTemplates([]);
    } finally {
      setLoading(false);
    }
  }

  function closeCreateModal() {
    setCreateOpen(false);
    setNewPhaseName('');
    setNewPhaseDescription('');
    setNewPhaseOrder('');
    setNewPhaseTasks(defaultPhaseTasks());
  }

  useEffect(() => {
    load();
  }, [userId]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((item) => `${item.template_name} ${item.name}`.toLowerCase().includes(needle));
  }, [rows, search]);

  async function createPhase(event: FormEvent) {
    event.preventDefault();

    if (!targetTemplateId) {
      notify({
        kind: 'info',
        title: 'Template required',
        description: 'Choose the onboarding template that should receive this phase.',
      });
      return;
    }

    try {
      await apiRequest({
        path: `/onboarding-templates/${encodeURIComponent(targetTemplateId)}/phases`,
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
      closeCreateModal();
      await load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  return (
    <section className="stack">
      <AdminPageIntro
        label="Phase Catalog"
        title="Phase Template Catalog"
        description="Review reusable phases and open details to edit structure and order."
        metrics={(
          <div className="workspace-metric-chip">
            <span>catalog size</span>
            <strong>{filtered.length}</strong>
            <span>{search ? `filtered by "${search}"` : 'all reusable phases currently loaded'}</span>
          </div>
        )}
        actions={(
          <button className="button button-primary" type="button" onClick={() => setCreateOpen(true)}>
            Create Phase
          </button>
        )}
      />

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div className="workspace-section-heading">
            <h3>Phase Templates ({filtered.length})</h3>
          </div>
          <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search phase/template" />
        </div>

        {loading ? <LoadingState label="Loading phase templates..." /> : null}
        {!loading && filtered.length === 0 ? <EmptyState label="No phase templates found." /> : null}
        {!loading && filtered.map((item) => (
          <div
            key={item.phase_template_id}
            className="list-row clickable-row"
            role="link"
            tabIndex={0}
            onClick={() => router.push(`${workspaceBase}/phases/${item.phase_template_id}`)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                router.push(`${workspaceBase}/phases/${item.phase_template_id}`);
              }
            }}
          >
            <div>
              <p className="row-title">{item.template_name} · {item.phase_order}. {item.name}</p>
              {item.description ? <p className="muted">{item.description}</p> : null}
              <p className="muted">Steps: {item.step_count}</p>
            </div>
            <div className="inline-actions">
              <Link
                href={`${workspaceBase}/phases/${item.phase_template_id}`}
                className="button button-ghost"
                onClick={(event) => event.stopPropagation()}
              >
                Details
              </Link>
            </div>
          </div>
        ))}
      </article>

      <Modal
        open={createOpen}
        title="Create Phase"
        description="Create a reusable phase inside an onboarding template and seed it with its first task."
        onClose={closeCreateModal}
      >
        <form className="stack" onSubmit={createPhase}>
          <label className="field">
            <span>Template *</span>
            <select required value={targetTemplateId} onChange={(event) => setTargetTemplateId(event.target.value)}>
              <option value="">Select template</option>
              {templates.map((template) => (
                <option key={template.template_id} value={template.template_id}>
                  {template.name} · v{template.version} · {(template.status || 'draft').toLowerCase()}
                </option>
              ))}
            </select>
          </label>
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
          <TemplateTaskEditor tasks={newPhaseTasks} onChange={setNewPhaseTasks} prefix="catalog-create-phase" />
          <div className="inline-actions modal-actions">
            <button className="button button-secondary" type="button" onClick={closeCreateModal}>
              Cancel
            </button>
            <button className="button button-primary" type="submit">Add Phase</button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
