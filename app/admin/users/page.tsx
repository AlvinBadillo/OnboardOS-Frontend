'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../components/admin/admin-primitives';
import { useDevUser } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import CopyIdButton from '../../../components/ui/copy-id-button';
import Modal from '../../../components/ui/modal';
import Pagination from '../../../components/ui/pagination';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import { ApiError, CreateUserPayload, User } from '../../../types';

const PAGE_SIZE = 10;
const defaultRoles = 'viewer';

const defaultForm: CreateUserPayload & { roles_input: string } = {
  name: '',
  email: '',
  password: '',
  is_active: true,
  roles_input: defaultRoles,
  roles: ['viewer'],
};

function parseRoles(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const role of input.split(',')) {
    const normalized = role.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

export default function UsersPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<User[]>([]);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [form, setForm] = useState(defaultForm);
  const [createOpen, setCreateOpen] = useState(false);

  const hasNextPage = rows.length === PAGE_SIZE;
  const activeUserCount = useMemo(() => rows.filter((item) => item.is_active).length, [rows]);

  async function load() {
    setLoading(true);
    try {
      const result = await apiRequest<User[]>({
        path: '/users',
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

  async function createUser(event: FormEvent) {
    event.preventDefault();
    const roles = parseRoles(form.roles_input);
    const payload: CreateUserPayload = {
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password?.trim() || undefined,
      is_active: form.is_active,
      roles,
    };

    if (!payload.name || !payload.email) {
      notify({ kind: 'info', title: 'Missing fields', description: 'Name and email are required.' });
      return;
    }

    try {
      const created = await apiRequest<User>({
        path: '/users',
        method: 'POST',
        userId,
        body: payload,
      });
      notify({
        kind: 'success',
        title: 'User created',
        description: `${created.name} (${created.email})`,
      });
      setForm(defaultForm);
      setCreateOpen(false);
      await load();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        notify({ kind: 'error', title: 'User already exists', description: 'A user with that email already exists.' });
        return;
      }
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  const subtitle = useMemo(() => {
    if (!search) return `Showing ${rows.length} users`;
    return `Showing ${rows.length} users for "${search}"`;
  }, [rows.length, search]);

  return (
    <section className="stack">
      <AdminPageIntro
        label="User Workspace"
        title="Users"
        description="Create and manage application users without creating a client record."
        actions={(
          <button className="button button-primary" type="button" onClick={() => setCreateOpen(true)}>
            New User
          </button>
        )}
        pulse
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>visible users</span>
              <strong>{rows.length}</strong>
              <span>{search ? `filtered by "${search}"` : 'current directory page'}</span>
            </div>
            <div className="workspace-metric-chip">
              <span>active users</span>
              <strong>{activeUserCount}</strong>
              <span>{rows.length - activeUserCount} inactive on the current page</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section workspace-section-dark">
        <div className="inline-actions spread">
          <div>
            <h3>User Directory</h3>
            <p className="workspace-section-copy">{subtitle}</p>
          </div>
          <input
            className="search-input"
            placeholder="Search users by name or email"
            value={search}
            onChange={(event) => {
              setOffset(0);
              setSearch(event.target.value);
            }}
          />
        </div>

        {loading ? <LoadingState label="Loading users..." /> : null}
        {!loading && rows.length === 0 ? <EmptyState label="No users found for current filter." /> : null}
        {!loading && rows.map((item) => (
          <div key={item.user_id} className="list-row">
            <div>
              <div className="inline-actions">
                <p className="row-title">{item.name}</p>
                <AdminStatusPill value={item.is_active ? 'active' : 'inactive'} />
              </div>
              <p className="muted">{item.email} · roles: {(item.roles || []).join(', ') || '-'}</p>
            </div>
            <div className="inline-actions">
              <CopyIdButton value={item.user_id} />
            </div>
          </div>
        ))}

        <Pagination offset={offset} limit={PAGE_SIZE} hasNextPage={hasNextPage} onChangeOffset={setOffset} />
      </article>

      <Modal
        open={createOpen}
        title="Create User"
        description="Keep the operator directory clean and role-aware without sacrificing the page layout."
        onClose={() => {
          setCreateOpen(false);
          setForm(defaultForm);
        }}
      >
        <form className="stack" onSubmit={createUser}>
          <div className="grid-2">
            <label className="field">
              <span>Name *</span>
              <input required value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} />
            </label>
            <label className="field">
              <span>Email *</span>
              <input required type="email" value={form.email} onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))} />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                minLength={8}
                value={form.password || ''}
                onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
                placeholder="Optional local login password"
              />
            </label>
            <label className="field">
              <span>Roles (comma-separated)</span>
              <input
                value={form.roles_input}
                onChange={(event) => setForm((prev) => ({ ...prev, roles_input: event.target.value }))}
                placeholder="viewer, onboarding_manager"
              />
            </label>
            <label className="checkbox-inline modal-checkbox">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) => setForm((prev) => ({ ...prev, is_active: event.target.checked }))}
              />
              Active user
            </label>
          </div>
          <div className="inline-actions modal-actions">
            <button className="button button-primary" type="submit">Create User</button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
