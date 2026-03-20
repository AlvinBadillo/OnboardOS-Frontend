'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import CopyIdButton from '../../../components/ui/copy-id-button';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import { PhaseTemplate } from '../../../types';

export default function PhaseCatalogPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<PhaseTemplate[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const result = await apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId });
        setRows(result);
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
        setRows([]);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [userId, notify]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((item) => `${item.template_name} ${item.name}`.toLowerCase().includes(needle));
  }, [rows, search]);

  return (
    <section className="stack">
      <article className="card">
        <h2>Phase Template Catalog</h2>
        <p className="muted">Review reusable phases and open details to edit structure and order.</p>
      </article>

      <article className="card">
        <div className="inline-actions spread">
          <h3>Phase Templates ({filtered.length})</h3>
          <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search phase/template" />
        </div>

        {loading ? <LoadingState label="Loading phase templates..." /> : null}
        {!loading && filtered.length === 0 ? <EmptyState label="No phase templates found." /> : null}
        {!loading && filtered.map((item) => (
          <div key={item.phase_template_id} className="list-row">
            <div>
              <p className="row-title">{item.template_name} · {item.phase_order}. {item.name}</p>
              <p className="muted">Steps: {item.step_count}</p>
            </div>
            <div className="inline-actions">
              <CopyIdButton value={item.phase_template_id} />
              <Link href={`/admin/phases/${item.phase_template_id}`} className="button button-ghost">Details</Link>
            </div>
          </div>
        ))}
      </article>
    </section>
  );
}
