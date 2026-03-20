'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import CopyIdButton from '../../../components/ui/copy-id-button';
import Pagination from '../../../components/ui/pagination';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { OnboardingTemplate } from '../../../types';

const PAGE_SIZE = 10;

function templateLookupValue(template: OnboardingTemplate): string {
  return (template.template_name || template.name || template.template_id || '').trim();
}

export default function TemplatesPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<OnboardingTemplate[]>([]);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [publishingTemplateId, setPublishingTemplateId] = useState('');

  const hasNextPage = rows.length === PAGE_SIZE;

  async function load() {
    setLoading(true);
    try {
      const result = await apiRequest<OnboardingTemplate[]>({
        path: '/onboarding-templates',
        userId,
        query: { search: search || undefined, limit: PAGE_SIZE, offset },
      });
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
  }, [userId, search, offset, notify]);

  async function publishTemplate(templateID: string) {
    const encodedTemplateID = encodeURIComponent(templateID);
    setPublishingTemplateId(templateID);
    try {
      const updated = await apiRequest<OnboardingTemplate>({
        path: `/onboarding-templates/${encodedTemplateID}/publish`,
        method: 'PATCH',
        userId,
      });
      notify({
        kind: 'success',
        title: 'Template published',
        description: `${updated.name} is now ${updated.status || 'published'}.`,
      });
      await load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPublishingTemplateId('');
    }
  }

  return (
    <section className="stack">
      <article className="card">
        <div className="inline-actions spread">
          <div>
            <h2>Onboarding Templates</h2>
            <p className="muted">Browse, publish, and manage onboarding templates.</p>
          </div>
          <Link href="/admin/templates/new" className="button button-primary">Create Template</Link>
        </div>
      </article>

      <article className="card">
        <div className="inline-actions spread">
          <h3>Template List ({rows.length})</h3>
          <input
            className="search-input"
            placeholder="Search templates by name"
            value={search}
            onChange={(event) => {
              setOffset(0);
              setSearch(event.target.value);
            }}
          />
        </div>

        {loading ? <LoadingState label="Loading templates..." /> : null}
        {!loading && rows.length === 0 ? <EmptyState label="No templates found." /> : null}
        {!loading && rows.map((item) => {
          const lookup = templateLookupValue(item);
          return (
            <div key={lookup} className="list-row">
              <div>
                <p className="row-title">{item.name}</p>
                <p className="muted">
                  v{item.version} · status: {(item.status || 'draft')} · category: {(item.category || 'general')} · {formatDate(item.created_at)}
                </p>
              </div>
              <div className="inline-actions">
                <CopyIdButton value={item.template_id} />
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => publishTemplate(item.template_id)}
                  disabled={(item.status || 'draft').toLowerCase() === 'published' || publishingTemplateId === item.template_id}
                >
                  {publishingTemplateId === item.template_id
                    ? 'Publishing...'
                    : (item.status || 'draft').toLowerCase() === 'published'
                      ? 'Published'
                      : 'Publish'}
                </button>
                <Link href={`/admin/templates/${encodeURIComponent(lookup)}`} className="button button-ghost">Details</Link>
              </div>
            </div>
          );
        })}

        <Pagination offset={offset} limit={PAGE_SIZE} hasNextPage={hasNextPage} onChangeOffset={setOffset} />
      </article>
    </section>
  );
}
