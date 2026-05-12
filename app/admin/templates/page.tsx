'use client';

import Link from 'next/link';
import { KeyboardEvent, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { AdminPageIntro, AdminStatusPill } from '../../../components/admin/admin-primitives';
import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import CopyIdButton from '../../../components/ui/copy-id-button';
import Pagination from '../../../components/ui/pagination';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, getTemplatePublishValidationIssues, normalizeErrorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { OnboardingTemplate, TemplatePublishValidationIssue } from '../../../types';

const PAGE_SIZE = 10;

export default function TemplatesPage() {
  const router = useRouter();
  const pathname = usePathname();
  const { userId } = useDevUser();
  const { notify } = useToast();
  const workspaceBase = pathname.startsWith('/onboarding-manager') ? '/onboarding-manager' : '/admin';

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<OnboardingTemplate[]>([]);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [publishingTemplateId, setPublishingTemplateId] = useState('');
  const [publishValidationErrors, setPublishValidationErrors] = useState<Record<string, TemplatePublishValidationIssue[]>>({});

  const hasNextPage = rows.length === PAGE_SIZE;
  const publishedCount = rows.filter((item) => (item.status || 'draft').toLowerCase() === 'published').length;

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
    setPublishValidationErrors((current) => ({ ...current, [templateID]: [] }));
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
      const validationIssues = getTemplatePublishValidationIssues(error);
      if (validationIssues.length > 0) {
        setPublishValidationErrors((current) => ({ ...current, [templateID]: validationIssues }));
      }
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setPublishingTemplateId('');
    }
  }

  function openTemplateDetails(templateID: string) {
    router.push(`${workspaceBase}/templates/${encodeURIComponent(templateID)}`);
  }

  function handleTemplateRowKeyDown(event: KeyboardEvent<HTMLDivElement>, templateID: string) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openTemplateDetails(templateID);
  }

  return (
    <section className="stack">
      <AdminPageIntro
        label="Template Workspace"
        title="Onboarding Templates"
        description="Browse, publish, and manage onboarding templates."
        actions={<Link href={`${workspaceBase}/templates/new`} className="button button-primary">Create Template</Link>}
        pulse
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>visible templates</span>
              <strong>{rows.length}</strong>
              <span>{search ? `filtered by "${search}"` : 'current list page'}</span>
            </div>
            <div className="workspace-metric-chip">
              <span>published now</span>
              <strong>{publishedCount}</strong>
              <span>{rows.length - publishedCount} still in draft on the current page</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div className="workspace-section-heading">
            <h3>Template List ({rows.length})</h3>
            <p className="workspace-section-copy">
              Promote templates to published when they are ready for direct client onboarding launches.
            </p>
          </div>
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
          const validationIssues = publishValidationErrors[item.template_id] || [];
          return (
            <div
              key={item.template_id}
              className="list-row clickable-row"
              role="link"
              tabIndex={0}
              onClick={() => openTemplateDetails(item.template_id)}
              onKeyDown={(event) => handleTemplateRowKeyDown(event, item.template_id)}
            >
              <div>
                <div className="inline-actions">
                  <p className="row-title">{item.name}</p>
                  <AdminStatusPill value={item.status || 'draft'} />
                </div>
                <p className="muted">
                  v{item.version} · status: {(item.status || 'draft')} · category: {(item.category || 'general')} · {formatDate(item.created_at)}
                </p>
                {validationIssues.length > 0 ? (
                  <div className="blocked">
                    <strong>Publish blocked</strong>
                    <ul>
                      {validationIssues.map((issue) => (
                        <li key={`${issue.field}-${issue.code}`}>{issue.message}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
              <div className="inline-actions" onClick={(event) => event.stopPropagation()}>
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
                <Link href={`${workspaceBase}/templates/${encodeURIComponent(item.template_id)}`} className="button button-ghost">Details</Link>
              </div>
            </div>
          );
        })}

        <Pagination offset={offset} limit={PAGE_SIZE} hasNextPage={hasNextPage} onChangeOffset={setOffset} />
      </article>
    </section>
  );
}
