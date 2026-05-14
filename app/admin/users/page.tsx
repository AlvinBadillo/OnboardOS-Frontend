'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../../components/admin/admin-primitives';
import { useAuth } from '../../../components/providers/dev-user-context';
import { useToast } from '../../../components/providers/toast-context';
import Modal from '../../../components/ui/modal';
import Pagination from '../../../components/ui/pagination';
import { EmptyState, LoadingState } from '../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../lib/api';
import {
  ApiError,
  Client,
  CreateUserPayload,
  SetUserActivePayload,
  TransferUserWorkPayload,
  TransferUserWorkResult,
  UpdateUserPayload,
  User,
  UserActiveWorkSummary,
} from '../../../types';

const PAGE_SIZE = 10;
const userTypeOptions = [
  { value: 'medido_admin', label: 'Medido Admin' },
  { value: 'medido_onboarding_manager', label: 'Medido Onboarding Manager' },
  { value: 'client_admin', label: 'Client Admin' },
  { value: 'client_member', label: 'Client Member' },
];
const clientLinkedRoles = new Set(['client_admin', 'client_member']);

const defaultForm: CreateUserPayload & { role: string } = {
  name: '',
  email: '',
  password: '',
  is_active: true,
  client_id: '',
  role: 'client_member',
  roles: ['client_member'],
};

type EditUserForm = {
  name: string;
  email: string;
  password: string;
  is_active: boolean;
  client_id: string;
  role: string;
  reason: string;
};

const defaultEditForm: EditUserForm = {
  name: '',
  email: '',
  password: '',
  is_active: true,
  client_id: '',
  role: 'client_member',
  reason: '',
};

export default function UsersPage() {
  const { user, userId } = useAuth();
  const { notify } = useToast();
  const pathname = usePathname();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<User[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [form, setForm] = useState(defaultForm);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState<EditUserForm>(defaultEditForm);
  const [transferUser, setTransferUser] = useState<User | null>(null);
  const [transferCandidates, setTransferCandidates] = useState<User[]>([]);
  const [transferToUserId, setTransferToUserId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [blockedActiveWork, setBlockedActiveWork] = useState<UserActiveWorkSummary | null>(null);
  const [savingUserAction, setSavingUserAction] = useState(false);

  const hasNextPage = rows.length === PAGE_SIZE;
  const activeUserCount = useMemo(() => rows.filter((item) => item.is_active).length, [rows]);
  const selectedCreateRoleRequiresClient = clientLinkedRoles.has(form.role);
  const selectedEditRoleRequiresClient = clientLinkedRoles.has(editForm.role);
  const isAdminUser = useMemo(() => (user?.roles || []).includes('medido_admin'), [user?.roles]);
  const userDetailBasePath = pathname.startsWith('/onboarding-manager/users') ? '/onboarding-manager/users' : '/admin/users';
  const createRoleOptions = useMemo(() => {
    const roles = new Set(user?.roles || []);
    if (roles.has('medido_admin')) return userTypeOptions;
    if (roles.has('medido_onboarding_manager')) {
      return userTypeOptions.filter((item) => item.value !== 'medido_admin');
    }
    return userTypeOptions.filter((item) => item.value === 'client_member');
  }, [user?.roles]);

  useEffect(() => {
    if (createRoleOptions.some((item) => item.value === form.role)) return;
    const fallback = createRoleOptions[0]?.value || 'client_member';
    setForm((prev) => ({ ...prev, role: fallback, roles: [fallback] }));
  }, [createRoleOptions, form.role]);

  useEffect(() => {
    async function loadClients() {
      try {
        const result = await apiRequest<Client[]>({
          path: '/clients',
          userId,
          query: { limit: 200, offset: 0 },
        });
        setClients(result);
        setForm((prev) => {
          if (!clientLinkedRoles.has(prev.role) || prev.client_id || result.length === 0) return prev;
          return { ...prev, client_id: result[0].client_id };
        });
      } catch {
        setClients([]);
      }
    }

    if (!userId) {
      setClients([]);
      return;
    }
    loadClients();
  }, [userId]);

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
    const selectedRole = form.role.trim();
    const payload: CreateUserPayload = {
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password?.trim() || undefined,
      is_active: form.is_active,
      roles: [selectedRole],
    };
    if (clientLinkedRoles.has(selectedRole)) {
      payload.client_id = (form.client_id || '').trim();
    }

    if (!payload.name || !payload.email || !selectedRole) {
      notify({ kind: 'info', title: 'Missing fields', description: 'Name, email, and user type are required.' });
      return;
    }
    if (clientLinkedRoles.has(selectedRole) && !payload.client_id) {
      notify({ kind: 'info', title: 'Missing client', description: 'Client Admin and Client Member users must be assigned to a client.' });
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
      setForm({ ...defaultForm, role: createRoleOptions[0]?.value || defaultForm.role, roles: [createRoleOptions[0]?.value || defaultForm.role], client_id: clients[0]?.client_id || '' });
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

  function openUserEditor(item: User) {
    setEditingUser(item);
    setEditForm({
      name: item.name || '',
      email: item.email || '',
      password: '',
      is_active: item.is_active,
      client_id: item.client_id || '',
      role: item.roles?.[0] || 'client_member',
      reason: '',
    });
  }

  async function updateUser(event: FormEvent) {
    event.preventDefault();
    if (!editingUser) return;
    const selectedRole = editForm.role.trim();
    const payload: UpdateUserPayload = {
      name: editForm.name.trim(),
      email: editForm.email.trim(),
      is_active: editForm.is_active,
      roles: [selectedRole],
      reason: editForm.reason.trim() || undefined,
    };
    if (editForm.password.trim()) {
      payload.password = editForm.password.trim();
    }
    if (clientLinkedRoles.has(selectedRole)) {
      payload.client_id = (editForm.client_id || '').trim();
    }

    if (!payload.name || !payload.email || !selectedRole) {
      notify({ kind: 'info', title: 'Missing fields', description: 'Name, email, and user type are required.' });
      return;
    }
    if (clientLinkedRoles.has(selectedRole) && !payload.client_id) {
      notify({ kind: 'info', title: 'Missing client', description: 'Client Admin and Client Member users must be assigned to a client.' });
      return;
    }

    setSavingUserAction(true);
    try {
      const updated = await apiRequest<User>({
        path: `/users/${editingUser.user_id}`,
        method: 'PATCH',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'User updated', description: `${updated.name || updated.email}: ${updated.roles.join(', ')}` });
      setEditingUser(null);
      setEditForm(defaultEditForm);
      await load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setSavingUserAction(false);
    }
  }

  async function deleteUser() {
    if (!editingUser) return;
    if (!window.confirm(`Delete ${editingUser.email}? This removes the user from active app access.`)) return;

    setSavingUserAction(true);
    try {
      await apiRequest<{ deleted: boolean }>({
        path: `/users/${editingUser.user_id}`,
        method: 'DELETE',
        userId,
        body: { reason: editForm.reason.trim() || undefined },
      });
      notify({ kind: 'success', title: 'User deleted', description: editingUser.email });
      setEditingUser(null);
      setEditForm(defaultEditForm);
      await load();
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setSavingUserAction(false);
    }
  }

  async function setUserLifecycle(item: User, isActive: boolean) {
    setSavingUserAction(true);
    try {
      const payload: SetUserActivePayload = { is_active: isActive };
      const updated = await apiRequest<User>({
        path: `/users/${item.user_id}/lifecycle`,
        method: 'PATCH',
        userId,
        body: payload,
      });
      notify({
        kind: 'success',
        title: updated.is_active ? 'User reactivated' : 'User deactivated',
        description: updated.email,
      });
      await load();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.payload?.active_work) {
        let candidates = rows;
        try {
          candidates = await apiRequest<User[]>({
            path: '/users',
            userId,
            query: { limit: 200, offset: 0 },
          });
        } catch {
          candidates = rows;
        }
        const activeCandidates = candidates.filter((row) => row.is_active && row.user_id !== item.user_id);
        setTransferUser(item);
        setTransferCandidates(activeCandidates);
        setBlockedActiveWork(error.payload.active_work);
        const firstTarget = activeCandidates[0];
        setTransferToUserId(firstTarget?.user_id || '');
        setTransferReason('Transfer before deactivation');
        notify({
          kind: 'info',
          title: 'Transfer required',
          description: 'This user owns active work. Transfer it before deactivation.',
        });
        return;
      }
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setSavingUserAction(false);
    }
  }

  async function transferWork(event: FormEvent) {
    event.preventDefault();
    if (!transferUser) return;
    const toUserId = transferToUserId.trim();
    if (!toUserId) {
      notify({ kind: 'info', title: 'Missing target', description: 'Select an active user to receive the work.' });
      return;
    }

    setSavingUserAction(true);
    try {
      const payload: TransferUserWorkPayload = {
        to_user_id: toUserId,
        reason: transferReason.trim() || undefined,
      };
      const transferred = await apiRequest<TransferUserWorkResult>({
        path: `/users/${transferUser.user_id}/transfer-work`,
        method: 'POST',
        userId,
        body: payload,
      });
      notify({
        kind: 'success',
        title: 'Work transferred',
        description: `${transferred.active_tasks_transferred} tasks and ${transferred.pending_approvals_transferred} approvals moved.`,
      });

      const userToDeactivate = transferUser;
      setTransferUser(null);
      setTransferCandidates([]);
      setBlockedActiveWork(null);
      setTransferToUserId('');
      setTransferReason('');

      await setUserLifecycle(userToDeactivate, false);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setSavingUserAction(false);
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
            <Link href={`${userDetailBasePath}/${item.user_id}`} className="manager-client-row-link">
              <div className="inline-actions">
                <p className="row-title">{item.name}</p>
                <AdminStatusPill value={item.is_active ? 'active' : 'inactive'} />
              </div>
              <p className="muted">{item.email} · roles: {(item.roles || []).join(', ') || '-'}</p>
            </Link>
            <div className="inline-actions">
              <Link href={`${userDetailBasePath}/${item.user_id}`} className="button button-ghost">
                View Details
              </Link>
              {isAdminUser ? (
                <>
                  <button className="button button-secondary" type="button" onClick={() => openUserEditor(item)}>
                    Edit
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={savingUserAction}
                    onClick={() => setUserLifecycle(item, !item.is_active)}
                  >
                    {item.is_active ? 'Deactivate' : 'Reactivate'}
                  </button>
                </>
              ) : null}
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
          setForm({ ...defaultForm, role: createRoleOptions[0]?.value || defaultForm.role, roles: [createRoleOptions[0]?.value || defaultForm.role], client_id: clients[0]?.client_id || '' });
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
              <span>User Type</span>
              <select
                required
                value={form.role}
                onChange={(event) => {
                  const role = event.target.value;
                  setForm((prev) => ({
                    ...prev,
                    role,
                    roles: [role],
                    client_id: clientLinkedRoles.has(role) ? (prev.client_id || clients[0]?.client_id || '') : '',
                  }));
                }}
              >
                {createRoleOptions.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
            {selectedCreateRoleRequiresClient ? (
              <label className="field">
                <span>Client *</span>
                <select
                  required
                  value={form.client_id || ''}
                  onChange={(event) => setForm((prev) => ({ ...prev, client_id: event.target.value }))}
                >
                  <option value="" disabled>Select client</option>
                  {clients.map((client) => (
                    <option key={client.client_id} value={client.client_id}>{client.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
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

      <Modal
        open={Boolean(editingUser)}
        title="Edit User"
        description={editingUser ? `Update account details, access, and role assignment for ${editingUser.email}.` : ''}
        onClose={() => {
          setEditingUser(null);
          setEditForm(defaultEditForm);
        }}
      >
        <form className="stack" onSubmit={updateUser}>
          <div className="grid-2">
            <label className="field">
              <span>Name *</span>
              <input required value={editForm.name} onChange={(event) => setEditForm((prev) => ({ ...prev, name: event.target.value }))} />
            </label>
            <label className="field">
              <span>Email *</span>
              <input required type="email" value={editForm.email} onChange={(event) => setEditForm((prev) => ({ ...prev, email: event.target.value }))} />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                minLength={8}
                value={editForm.password}
                onChange={(event) => setEditForm((prev) => ({ ...prev, password: event.target.value }))}
                placeholder="Leave blank to keep current password"
              />
            </label>
            <label className="field">
              <span>User Type</span>
              <select
                required
                value={editForm.role}
                onChange={(event) => {
                  const role = event.target.value;
                  setEditForm((prev) => ({
                    ...prev,
                    role,
                    client_id: clientLinkedRoles.has(role) ? (prev.client_id || clients[0]?.client_id || '') : '',
                  }));
                }}
              >
                {userTypeOptions.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
            {selectedEditRoleRequiresClient ? (
              <label className="field">
                <span>Client *</span>
                <select
                  required
                  value={editForm.client_id || ''}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, client_id: event.target.value }))}
                >
                  <option value="" disabled>Select client</option>
                  {clients.map((client) => (
                    <option key={client.client_id} value={client.client_id}>{client.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="field">
              <span>Reason</span>
              <input value={editForm.reason} onChange={(event) => setEditForm((prev) => ({ ...prev, reason: event.target.value }))} />
            </label>
            <label className="checkbox-inline modal-checkbox">
              <input
                type="checkbox"
                checked={editForm.is_active}
                onChange={(event) => setEditForm((prev) => ({ ...prev, is_active: event.target.checked }))}
              />
              Active user
            </label>
          </div>
          <div className="inline-actions modal-actions">
            <button className="button button-primary" type="submit" disabled={savingUserAction}>Save User</button>
            <button className="button button-danger" type="button" disabled={savingUserAction} onClick={deleteUser}>Delete User</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(transferUser)}
        title="Transfer Active Work"
        description={transferUser ? `${transferUser.email} owns active work that must move before deactivation.` : ''}
        onClose={() => {
          setTransferUser(null);
          setTransferCandidates([]);
          setBlockedActiveWork(null);
          setTransferToUserId('');
          setTransferReason('');
        }}
      >
        <form className="stack" onSubmit={transferWork}>
          {blockedActiveWork ? (
            <div className="grid-2">
              <div className="workspace-metric-chip">
                <span>active tasks</span>
                <strong>{blockedActiveWork.active_task_count}</strong>
              </div>
              <div className="workspace-metric-chip">
                <span>pending approvals</span>
                <strong>{blockedActiveWork.pending_approval_count}</strong>
              </div>
            </div>
          ) : null}
          <label className="field">
            <span>Transfer to active user</span>
            <select required value={transferToUserId} onChange={(event) => setTransferToUserId(event.target.value)}>
              <option value="">Select target user</option>
              {transferCandidates.map((row) => (
                <option key={row.user_id} value={row.user_id}>
                  {row.name} · {row.email}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Reason</span>
            <input value={transferReason} onChange={(event) => setTransferReason(event.target.value)} />
          </label>
          <div className="inline-actions modal-actions">
            <button className="button button-primary" type="submit" disabled={savingUserAction}>Transfer and Deactivate</button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
