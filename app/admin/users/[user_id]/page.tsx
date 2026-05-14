'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useParams, usePathname } from 'next/navigation';

import { AdminPageIntro, AdminStatusPill } from '../../../../components/admin/admin-primitives';
import { useAuth } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import Modal from '../../../../components/ui/modal';
import { LoadingState } from '../../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../../lib/api';
import {
  Client,
  UpdateUserPayload,
  User,
} from '../../../../types';

const editableTargetRoles = new Set(['medido_onboarding_manager', 'client_admin', 'client_member']);
const clientLinkedRoles = new Set(['client_admin', 'client_member']);
const adminRoleOptions = [
  { value: 'medido_admin', label: 'Medido Admin' },
  { value: 'medido_onboarding_manager', label: 'Medido Onboarding Manager' },
  { value: 'client_admin', label: 'Client Admin' },
  { value: 'client_member', label: 'Client Member' },
];
const managerRoleOptions = adminRoleOptions.filter((item) => item.value !== 'medido_admin');

type EditUserForm = {
  name: string;
  email: string;
  password: string;
  role: string;
  client_id: string;
  is_active: boolean;
  reason: string;
};

function firstRole(user: User | null) {
  return user?.roles?.[0] || 'client_member';
}

function clientName(clients: Client[], clientId?: string | null) {
  if (!clientId) return '-';
  return clients.find((client) => client.client_id === clientId)?.name || clientId;
}

function buildForm(user: User): EditUserForm {
  return {
    name: user.name || '',
    email: user.email || '',
    password: '',
    role: firstRole(user),
    client_id: user.client_id || '',
    is_active: user.is_active,
    reason: '',
  };
}

export default function UserDetailPage() {
  const params = useParams<{ user_id?: string }>();
  const pathname = usePathname();
  const { user: signedInUser, userId } = useAuth();
  const { notify } = useToast();
  const targetUserId = params.user_id || '';

  const [loading, setLoading] = useState(true);
  const [targetUser, setTargetUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<EditUserForm>({
    name: '',
    email: '',
    password: '',
    role: 'client_member',
    client_id: '',
    is_active: true,
    reason: '',
  });

  const isAdminUser = useMemo(() => (signedInUser?.roles || []).includes('medido_admin'), [signedInUser?.roles]);
  const isOnboardingManager = useMemo(
    () => (signedInUser?.roles || []).includes('medido_onboarding_manager'),
    [signedInUser?.roles],
  );
  const basePath = pathname.startsWith('/onboarding-manager/users') ? '/onboarding-manager/users' : '/admin/users';
  const isOnboardingManagerWorkspace = basePath === '/onboarding-manager/users';
  const role = firstRole(targetUser);
  const roleOptions = isAdminUser ? adminRoleOptions : managerRoleOptions;
  const selectedRoleRequiresClient = clientLinkedRoles.has(form.role);
  const canEdit = Boolean(
    targetUser
    && !isOnboardingManagerWorkspace
    && targetUser.user_id !== signedInUser?.user_id
    && (isAdminUser || isOnboardingManager)
    && (isAdminUser || editableTargetRoles.has(role)),
  );

  async function load() {
    if (!targetUserId) return;
    setLoading(true);
    try {
      const [loadedUser, loadedClients] = await Promise.all([
        apiRequest<User>({ path: `/users/${targetUserId}`, userId }),
        apiRequest<Client[]>({ path: '/clients', userId, query: { limit: 200, offset: 0 } }).catch(() => []),
      ]);
      setTargetUser(loadedUser);
      setForm(buildForm(loadedUser));
      setClients(loadedClients);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
      setTargetUser(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [targetUserId, userId]);

  function openEditor() {
    if (!targetUser) return;
    setForm(buildForm(targetUser));
    setEditOpen(true);
  }

  async function saveUser(event: FormEvent) {
    event.preventDefault();
    if (!targetUser) return;

    const name = form.name.trim();
    const email = form.email.trim();
    const nextRole = form.role.trim();
    if (!name || !email || !nextRole) {
      notify({ kind: 'info', title: 'Missing fields', description: 'Name, email, and user type are required.' });
      return;
    }
    if (!isAdminUser && !editableTargetRoles.has(nextRole)) {
      notify({ kind: 'error', title: 'Insufficient permissions', description: 'Onboarding managers cannot assign Medido Admin access.' });
      return;
    }
    if (clientLinkedRoles.has(nextRole) && !form.client_id.trim()) {
      notify({ kind: 'info', title: 'Missing client', description: 'Client Admin and Client Member users must be assigned to a client.' });
      return;
    }

    setSaving(true);
    try {
      const payload: UpdateUserPayload = {
        name,
        email,
        password: form.password.trim() || undefined,
        roles: [nextRole],
        client_id: clientLinkedRoles.has(nextRole) ? form.client_id.trim() : undefined,
        is_active: form.is_active,
        reason: form.reason.trim() || undefined,
      };
      const updated = await apiRequest<User>({
        path: `/users/${targetUser.user_id}`,
        method: 'PATCH',
        userId,
        body: payload,
      });

      setTargetUser(updated);
      setForm(buildForm(updated));
      setEditOpen(false);
      notify({ kind: 'success', title: 'User updated', description: `${updated.name} (${updated.email})` });
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setSaving(false);
    }
  }

  async function deleteUser() {
    if (!targetUser || !canEdit) return;
    if (!window.confirm(`Delete ${targetUser.email}? This cannot be undone.`)) return;

    setSaving(true);
    try {
      await apiRequest<{ deleted: boolean }>({
        path: `/users/${targetUser.user_id}`,
        method: 'DELETE',
        userId,
        body: { reason: `Deleted from admin user detail for ${targetUser.email}` },
      });
      notify({ kind: 'success', title: 'User deleted', description: targetUser.email });
      window.location.href = basePath;
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState label="Loading user details..." />;

  if (!targetUser) {
    return (
      <section className="stack">
        <article className="card workspace-section">
          <h3>User not found</h3>
          <p className="workspace-section-copy">The selected user could not be loaded.</p>
          <Link href={basePath} className="button button-secondary">Back to Users</Link>
        </article>
      </section>
    );
  }

  return (
    <section className="stack">
      <AdminPageIntro
        label="User Detail"
        title={targetUser.name}
        description={targetUser.email}
        actions={(
          <>
            {canEdit ? (
              <button className="button button-primary" type="button" onClick={openEditor}>
                Edit User
              </button>
            ) : null}
            <Link href={basePath} className="button button-secondary">Back to Users</Link>
          </>
        )}
        pulse
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>status</span>
              <strong>{targetUser.is_active ? 'Active' : 'Inactive'}</strong>
              <span>current account lifecycle</span>
            </div>
            <div className="workspace-metric-chip">
              <span>user type</span>
              <strong>{role.replace(/_/g, ' ')}</strong>
              <span>{canEdit ? 'editable from this workspace' : 'view only from this workspace'}</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section">
        <div className="workspace-section-header">
          <div className="workspace-section-heading">
            <h3>User Information</h3>
          <p className="workspace-section-copy">Application identity, role, client scope, and account state.</p>
          </div>
          <AdminStatusPill value={targetUser.is_active ? 'active' : 'inactive'} />
        </div>
        <div className="workspace-detail-grid">
          <p><strong>Name:</strong> {targetUser.name || '-'}</p>
          <p><strong>Email:</strong> {targetUser.email || '-'}</p>
          <p><strong>User Type:</strong> {(targetUser.roles || []).join(', ') || '-'}</p>
          <p><strong>Client:</strong> {clientName(clients, targetUser.client_id)}</p>
          <p><strong>Status:</strong> {targetUser.is_active ? 'Active' : 'Inactive'}</p>
          <p><strong>Edit Access:</strong> {canEdit ? 'Available' : 'View only'}</p>
        </div>
      </article>

      <Modal
        open={editOpen}
        title="Edit User"
        description={`Update account details for ${targetUser.email}.`}
        onClose={() => {
          setEditOpen(false);
          setForm(buildForm(targetUser));
        }}
      >
        <form className="stack" onSubmit={saveUser}>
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
                value={form.password}
                placeholder="Leave blank to keep current password"
                onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
              />
            </label>
            {selectedRoleRequiresClient ? (
              <label className="field">
                <span>Client *</span>
                <select
                  required
                  value={form.client_id}
                  onChange={(event) => setForm((prev) => ({ ...prev, client_id: event.target.value }))}
                >
                  <option value="" disabled>Select client</option>
                  {clients.map((client) => (
                    <option key={client.client_id} value={client.client_id}>{client.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          <div className="stack-sm">
            <div className="field">
              <span>User Type</span>
              <div className="user-role-options" role="radiogroup" aria-label="User Type">
                {roleOptions.map((item) => {
                  const selected = form.role === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      className={`button ${selected ? 'button-primary' : 'button-secondary'} user-role-option`}
                      aria-pressed={selected}
                      onClick={() => setForm((prev) => ({
                        ...prev,
                        role: item.value,
                        client_id: clientLinkedRoles.has(item.value) ? (prev.client_id || clients[0]?.client_id || '') : '',
                      }))}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="checkbox-inline modal-checkbox">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) => setForm((prev) => ({ ...prev, is_active: event.target.checked }))}
              />
              Active user
            </label>
            <label className="field">
              <span>Reason</span>
              <input value={form.reason} onChange={(event) => setForm((prev) => ({ ...prev, reason: event.target.value }))} />
            </label>
          </div>
          <div className="inline-actions modal-actions">
            <button className="button button-secondary" type="button" onClick={() => setEditOpen(false)}>
              Cancel
            </button>
            <button className="button button-primary" type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save User'}
            </button>
            <button className="button button-danger" type="button" disabled={saving} onClick={deleteUser}>
              Delete User
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
