'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../components/admin/admin-primitives';
import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import CopyIdButton from '../../../components/ui/copy-id-button';
import Modal from '../../../components/ui/modal';
import Pagination from '../../../components/ui/pagination';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import {
  ApiError,
  Client,
  CreateClientPayload,
  CreateOnboardingInstancePayload,
  OnboardingInstance,
  OnboardingTemplate,
} from '../../../types';

const defaultForm: CreateClientPayload = {
  name: '',
  business_email: '',
  primary_contact_name: '',
  primary_contact_email: '',
  phone_number: '',
  country_region: 'PR',
  status: 'draft',
  confirm_duplicate: false,
};

const PAGE_SIZE = 10;

function templateLookupValue(template?: OnboardingTemplate): string {
  return (template?.template_id || template?.template_name || template?.name || '').trim();
}

function onboardingLookupValue(instance: OnboardingInstance): string {
  return (instance.instance_id || instance.instance_name || instance.name || '').trim();
}

function hasCurrentOnboardingInstance(instance?: OnboardingInstance): boolean {
  const status = (instance?.status || '').toLowerCase();
  return status === 'active' || status === 'not_started';
}

export default function ClientsPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [form, setForm] = useState<CreateClientPayload>(defaultForm);
  const [pendingDuplicatePayload, setPendingDuplicatePayload] = useState<CreateClientPayload | null>(null);
  const [templates, setTemplates] = useState<OnboardingTemplate[]>([]);
  const [instances, setInstances] = useState<OnboardingInstance[]>([]);
  const [selectedTemplateLookup, setSelectedTemplateLookup] = useState('');
  const [adminOverride, setAdminOverride] = useState(false);
  const [launchingClientId, setLaunchingClientId] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const hasNextPage = rows.length === PAGE_SIZE;
  const publishedTemplates = useMemo(
    () => templates.filter((item) => (item.status || 'draft').toLowerCase() === 'published'),
    [templates],
  );
  const currentInstanceClientIds = useMemo(
    () => new Set(instances.filter(hasCurrentOnboardingInstance).map((item) => item.client_id)),
    [instances],
  );

  async function load() {
    setLoading(true);
    try {
      const result = await apiRequest<Client[]>({
        path: '/clients',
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
  }, [userId, search, offset]);

  useEffect(() => {
    async function loadTemplates() {
      try {
        const [templateResult, instanceResult] = await Promise.all([
          apiRequest<OnboardingTemplate[]>({
            path: '/onboarding-templates',
            userId,
            query: { limit: 200, offset: 0 },
          }),
          apiRequest<OnboardingInstance[]>({
            path: '/onboarding-instances',
            userId,
            query: { limit: 500, offset: 0 },
          }),
        ]);
        setTemplates(templateResult);
        setInstances(instanceResult);
        setSelectedTemplateLookup(
          (current) =>
            current ||
            templateLookupValue(
              templateResult.find((item) => (item.status || '').toLowerCase() === 'published') || templateResult[0],
            ),
        );
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
        setTemplates([]);
        setInstances([]);
      }
    }

    loadTemplates();
  }, [userId, notify]);

  async function create(payload: CreateClientPayload) {
    try {
      const created = await apiRequest<{ client_id: string; name: string }>({
        path: '/clients',
        method: 'POST',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Client created', description: `${created.name} (${created.client_id})` });
      setPendingDuplicatePayload(null);
      setForm(defaultForm);
      setCreateOpen(false);
      load();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.payload?.requires_confirmation) {
        setPendingDuplicatePayload(payload);
        notify({ kind: 'info', title: 'Duplicate warning', description: 'Backend requires confirmation before create.' });
        return;
      }
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    await create({ ...form });
  }

  async function createAnyway() {
    if (!pendingDuplicatePayload) return;
    await create({ ...pendingDuplicatePayload, confirm_duplicate: true });
  }

  async function startOnboardingForClient(clientId: string) {
    if (currentInstanceClientIds.has(clientId)) {
      notify({
        kind: 'info',
        title: 'Current onboarding exists',
        description: 'Remove the client’s current onboarding instance before assigning a new template.',
      });
      return;
    }

    if (!selectedTemplateLookup) {
      notify({ kind: 'info', title: 'Template required', description: 'Select a published template before starting onboarding.' });
      return;
    }

    const template = templates.find((item) => templateLookupValue(item) === selectedTemplateLookup);
    if (!template) {
      notify({ kind: 'error', title: 'Template not found', description: 'The selected template is no longer available.' });
      return;
    }

    setLaunchingClientId(clientId);
    try {
      const byNamePayload: CreateOnboardingInstancePayload = {
        client_id: clientId,
        template_id: template.template_id,
        template_name: template.name,
        admin_override: adminOverride,
      };
      const byIdPayload: CreateOnboardingInstancePayload = {
        client_id: clientId,
        template_id: template.template_id,
        admin_override: adminOverride,
      };

      let created: OnboardingInstance;
      try {
        created = await apiRequest<OnboardingInstance>({
          path: '/onboarding-instances',
          method: 'POST',
          userId,
          body: byNamePayload,
        });
      } catch (error) {
        if (!(error instanceof ApiError) || ![400, 404].includes(error.status) || !template.template_id) {
          throw error;
        }
        created = await apiRequest<OnboardingInstance>({
          path: '/onboarding-instances',
          method: 'POST',
          userId,
          body: byIdPayload,
        });
      }

      notify({
        kind: 'success',
        title: 'Onboarding started',
        description: `Pipeline ${onboardingLookupValue(created)} created for client ${clientId}.`,
      });
      setInstances((prev) => [created, ...prev.filter((item) => item.instance_id !== created.instance_id)]);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setLaunchingClientId('');
    }
  }

  const subtitle = useMemo(() => {
    if (!search) return `Showing ${rows.length} rows`;
    return `Showing ${rows.length} rows for "${search}"`;
  }, [rows.length, search]);

  return (
    <section className="stack">
      <AdminPageIntro
        label="Client Workspace"
        title="Clients"
        description="Create clients, search records, and launch onboarding from a published template."
        actions={(
          <button className="button button-primary" type="button" onClick={() => setCreateOpen(true)}>
            New Client
          </button>
        )}
        pulse
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>visible clients</span>
              <strong>{rows.length}</strong>
              <span>{search ? `filtered by "${search}"` : 'current directory page'}</span>
            </div>
            <div className="workspace-metric-chip">
              <span>published templates</span>
              <strong>{publishedTemplates.length}</strong>
              <span>available for direct onboarding launch</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section">
        <div className="inline-actions spread">
          <div>
            <h3>Launch Queue</h3>
            <p className="workspace-section-copy">
              Choose the published template that should power the quick-start action from the list below.
            </p>
          </div>
        </div>

          <div className="panel subtle stack-sm">
          <p className="muted">Quick action: launch onboarding directly from this list for clients without a current onboarding instance.</p>
          {publishedTemplates.length === 0 ? (
            <p className="muted">No published templates found. Create a template with status `published` first.</p>
          ) : null}
          <div className="grid-2">
            <label className="field">
              <span>Published template</span>
              <select value={selectedTemplateLookup} onChange={(event) => setSelectedTemplateLookup(event.target.value)}>
                <option value="">Select a template</option>
                {templates.map((item) => {
                  const status = (item.status || 'draft').toLowerCase();
                  const isPublished = status === 'published';
                  const lookup = templateLookupValue(item);
                  return (
                    <option key={lookup} value={lookup} disabled={!isPublished}>
                      {item.name} v{item.version} · {(item.category || 'general')} · {status}
                    </option>
                  );
                })}
              </select>
            </label>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={adminOverride}
                onChange={(event) => setAdminOverride(event.target.checked)}
              />
              Use admin override
            </label>
          </div>
        </div>
      </article>

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div>
            <h3>Client List</h3>
            <p className="workspace-section-copy">{subtitle}</p>
          </div>
          <input className="search-input" placeholder="Search clients by name" value={search} onChange={(e) => {
            setOffset(0);
            setSearch(e.target.value);
          }} />
        </div>

        {loading ? <LoadingState label="Loading clients..." /> : null}
        {!loading && rows.length === 0 ? <EmptyState label="No clients found for current filter." /> : null}
        {!loading && rows.map((item) => (
          <div className="list-row" key={item.client_id}>
            <div>
              <div className="inline-actions">
                <p className="row-title">{item.name}</p>
                <AdminStatusPill value={item.status} />
              </div>
              <p className="muted">{item.status} · {formatDate(item.created_at)}</p>
            </div>
            <div className="inline-actions">
              <CopyIdButton value={item.client_id} />
              <button
                className="button button-secondary"
                type="button"
                onClick={() => startOnboardingForClient(item.client_id)}
                disabled={currentInstanceClientIds.has(item.client_id) || launchingClientId === item.client_id}
                title={currentInstanceClientIds.has(item.client_id) ? 'Client already has a current onboarding instance. Remove it from client detail before starting another.' : ''}
              >
                {launchingClientId === item.client_id ? 'Starting...' : 'Start Onboarding'}
              </button>
              <Link href={`/client/${item.client_id}`} className="button button-ghost">Client View</Link>
              <Link href={`/admin/clients/${item.client_id}`} className="button button-ghost">Details</Link>
            </div>
          </div>
        ))}

        <Pagination offset={offset} limit={PAGE_SIZE} hasNextPage={hasNextPage} onChangeOffset={setOffset} />
      </article>

      <Modal
        open={createOpen}
        title="Create Client"
        description="Capture the client record first, then move into template selection and pipeline launch."
        onClose={() => {
          setCreateOpen(false);
          setPendingDuplicatePayload(null);
          setForm(defaultForm);
        }}
      >
        <form className="stack" onSubmit={submit}>
          <div className="grid-2">
            <label className="field"><span>Name *</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="field"><span>Business Email *</span><input required type="email" value={form.business_email} onChange={(e) => setForm({ ...form, business_email: e.target.value })} /></label>
            <label className="field"><span>Primary Contact Name *</span><input required value={form.primary_contact_name} onChange={(e) => setForm({ ...form, primary_contact_name: e.target.value })} /></label>
            <label className="field"><span>Primary Contact Email *</span><input required type="email" value={form.primary_contact_email} onChange={(e) => setForm({ ...form, primary_contact_email: e.target.value })} /></label>
            <label className="field"><span>Phone Number *</span><input required value={form.phone_number} onChange={(e) => setForm({ ...form, phone_number: e.target.value })} /></label>
            <label className="field"><span>Country / Region *</span><input required value={form.country_region} onChange={(e) => setForm({ ...form, country_region: e.target.value })} /></label>
            <label className="field">
              <span>Status</span>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'draft' | 'active' })}>
                <option value="draft">draft</option>
                <option value="active">active</option>
              </select>
            </label>
            <label className="field"><span>Time Zone</span><input value={form.time_zone || ''} onChange={(e) => setForm({ ...form, time_zone: e.target.value })} /></label>
            <label className="field span-2"><span>Billing Address</span><input value={form.billing_address || ''} onChange={(e) => setForm({ ...form, billing_address: e.target.value })} /></label>
            <label className="field span-2"><span>Notes</span><textarea rows={3} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          </div>
          <div className="inline-actions modal-actions">
            <button className="button button-primary" type="submit">Create Client</button>
            {pendingDuplicatePayload ? <button type="button" className="button button-secondary" onClick={createAnyway}>Create anyway</button> : null}
          </div>
        </form>
      </Modal>
    </section>
  );
}
