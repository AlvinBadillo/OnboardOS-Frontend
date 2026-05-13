'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { AdminPageIntro, AdminStatusPill } from '../../components/admin/admin-primitives';
import { useDevUser } from '../../components/providers/dev-user-context';
import { useToast } from '../../components/providers/toast-context';
import { EmptyState, LoadingState } from '../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import {
  ApiError,
  StepApproval,
  Client,
  OnboardingInstance,
  OnboardingInstanceDetailResponse,
  User,
} from '../../types';

const FETCH_LIMIT = 200;
type ApprovalNoteInputs = Record<string, string>;

function encodeLookup(value: string): string {
  return encodeURIComponent(value.trim());
}

function onboardingLookupValue(instance: OnboardingInstance): string {
  return (instance.instance_id || instance.instance_name || instance.name || '').trim();
}

function instanceDisplayName(instance?: Partial<OnboardingInstance> | null): string {
  if (!instance) return 'Onboarding Instance';
  return (
    (instance.name || instance.instance_name || instance.template_name || '').trim()
    || 'Onboarding Instance'
  );
}

function normalizeStatus(value?: string | null) {
  return (value || 'unknown').toLowerCase();
}

function isActiveWorkStatus(value?: string | null) {
  const status = normalizeStatus(value);
  return status === 'active' || status === 'in_progress';
}

export default function OnboardingManagerPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [clients, setClients] = useState<Client[]>([]);
  const [instances, setInstances] = useState<OnboardingInstance[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<StepApproval[]>([]);
  const [approvalsError, setApprovalsError] = useState<string | null>(null);
  const [approvalNotes, setApprovalNotes] = useState<ApprovalNoteInputs>({});
  const [updatingApprovalId, setUpdatingApprovalId] = useState<string | null>(null);

  const usersById = useMemo(() => {
    const map = new Map<string, User>();
    for (const user of users) map.set(user.user_id, user);
    return map;
  }, [users]);
  const clientNamesById = useMemo(() => {
    const map = new Map<string, string>();
    for (const client of clients) map.set(client.client_id, client.name);
    return map;
  }, [clients]);

  function formatOwnerName(ownerUserId?: string | null, fallback = 'unassigned') {
    if (!ownerUserId) return fallback;
    return usersById.get(ownerUserId)?.name || 'assigned user';
  }

  function notifyApiError(error: unknown, fallbackTitle: string) {
    if (error instanceof ApiError && error.status === 403) {
      notify({
        kind: 'error',
        title: 'Insufficient permissions',
        description: `${fallbackTitle} is not allowed for your current role or scope.`,
      });
      return;
    }
    const msg = normalizeErrorMessage(error);
    notify({ kind: 'error', title: msg.title, description: msg.description });
  }

  const activeOnboardingCount = useMemo(
    () => clients.filter((client) =>
      instances.some((instance) => instance.client_id === client.client_id && isActiveWorkStatus(instance.status)),
    ).length,
    [clients, instances],
  );

  async function load() {
    setLoading(true);

    const [clientsRes, instancesRes, usersRes] = await Promise.allSettled([
      apiRequest<Client[]>({
        path: '/clients',
        userId,
        query: { limit: FETCH_LIMIT, offset: 0 },
      }),
      apiRequest<OnboardingInstance[]>({
        path: '/onboarding-instances',
        userId,
        query: { limit: FETCH_LIMIT, offset: 0 },
      }),
      apiRequest<User[]>({
        path: '/users',
        userId,
        query: { limit: FETCH_LIMIT, offset: 0 },
      }),
    ]);

    if (clientsRes.status === 'rejected') {
      const msg = normalizeErrorMessage(clientsRes.reason);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
    if (instancesRes.status === 'rejected') {
      const msg = normalizeErrorMessage(instancesRes.reason);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
    if (usersRes.status === 'rejected') {
      const msg = normalizeErrorMessage(usersRes.reason);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }

    const nextClients = clientsRes.status === 'fulfilled' ? clientsRes.value : [];
    const nextInstances = instancesRes.status === 'fulfilled' ? instancesRes.value : [];
    const nextUsers = usersRes.status === 'fulfilled' ? usersRes.value : [];

    setClients(nextClients);
    setInstances(nextInstances);
    setUsers(nextUsers);

    const detailResults = await Promise.allSettled(
      nextInstances.map((instance) =>
        apiRequest<OnboardingInstanceDetailResponse>({
          path: `/onboarding-instances/${encodeLookup(onboardingLookupValue(instance))}`,
          userId,
        })),
    );

    const pendingRows: StepApproval[] = [];
    const detailFailures = detailResults.filter((result) => result.status === 'rejected');

    const clientNameByID = new Map(nextClients.map((client) => [client.client_id, client.name]));

    for (const result of detailResults) {
      if (result.status !== 'fulfilled') continue;
      const detail = result.value.onboarding_instance;
      for (const phase of detail.phases || []) {
        for (const step of phase.steps || []) {
          if (normalizeStatus(step.status) !== 'submitted' || !step.requires_approval) continue;
          pendingRows.push({
            approval_id: step.step_instance_id,
            status: 'pending',
            submitted_at: undefined,
            assigned_approver_user_id: step.approver_user_id || null,
            client_id: detail.client_id,
            client_name: detail.client_name || clientNameByID.get(detail.client_id) || 'Client',
            instance_id: detail.instance_id,
            instance_name: instanceDisplayName(detail),
            phase_instance_id: phase.phase_instance_id,
            phase_name: phase.name,
            step_instance_id: step.step_instance_id,
            step_name: step.name,
            step_order: step.step_order,
            step_owner_user_id: step.owner_user_id || null,
          });
        }
      }
    }

    setPendingApprovals(pendingRows);
    if (detailFailures.length > 0) {
      const msg = normalizeErrorMessage((detailFailures[0] as PromiseRejectedResult).reason);
      setApprovalsError(`Some approvals could not be loaded: ${msg.description}`);
    } else {
      setApprovalsError(null);
    }

    if (nextInstances.length === 0) {
      setPendingApprovals([]);
      setApprovalsError(null);
    }

    setLoading(false);
  }

  useEffect(() => {
    load();
  }, [userId]);


  async function updateApproval(approval: StepApproval, decision: "approve" | "reject") {
    const notes = approvalNotes[approval.approval_id]?.trim() || undefined;
    if (decision === 'reject' && !notes) {
      notify({ kind: 'info', title: 'Reason required', description: 'Please provide a rejection reason.' });
      return;
    }
    setUpdatingApprovalId(approval.approval_id);
    try {
      await apiRequest({
        path: '/step-instances/' + approval.step_instance_id + '/' + decision,
        method: "POST",
        userId,
        body: decision === 'reject' ? { reason: notes } : {},
      });
      notify({ kind: "success", title: decision === "approve" ? "Step approved" : "Step rejected" });
      setApprovalNotes((prev) => ({ ...prev, [approval.approval_id]: "" }));
      await load();
    } catch (error) {
      notifyApiError(error, decision === 'approve' ? 'Step approval' : 'Step rejection');
    } finally {
      setUpdatingApprovalId(null);
    }
  }

  if (loading) return <LoadingState label="Loading Medido Onboarding Manager workspace..." />;

  return (
    <section className="stack">
      <AdminPageIntro
        label="Role Workspace"
        title="Medido Onboarding Manager"
        description="Review submitted onboarding steps and handle approval decisions from one queue."
        pulse
        actions={(
          <button className="button button-secondary" type="button" onClick={load}>
            Refresh
          </button>
        )}
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>clients tracked</span>
              <strong>{clients.length}</strong>
              <span>{activeOnboardingCount} with active/in progress onboarding work</span>
            </div>
            <div className="workspace-metric-chip">
              <span>onboarding instances</span>
              <strong>{instances.length}</strong>
              <span>{instances.length === 0 ? 'no pipelines available' : 'live and historical snapshots'}</span>
            </div>
            <div className="workspace-metric-chip">
              <span>pending approvals</span>
              <strong>{pendingApprovals.length}</strong>
              <span>submitted steps awaiting decision</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section">
        <div className="inline-actions spread">
          <div>
            <h3>Pending Approvals Inbox</h3>
            <p className="workspace-section-copy">Review submitted steps and approve or reject with optional notes.</p>
          </div>
        </div>

        {approvalsError ? (
          <article className="card blocked">
            <h3>Approval inbox unavailable</h3>
            <p className="muted">{approvalsError}</p>
          </article>
        ) : null}

        {!approvalsError && pendingApprovals.length === 0 ? <EmptyState label="No pending approvals right now." /> : null}

        {!approvalsError && pendingApprovals.map((approval) => {
          const approvalOwnerLabel = formatOwnerName(approval.step_owner_user_id, '-');

          return (
            <div key={approval.approval_id} className="list-row">
              <div>
                <div className="inline-actions">
                  <p className="row-title">{approval.phase_name || "Phase"} · {approval.step_order || "-"}. {approval.step_name || 'Approval step'}</p>
                  <AdminStatusPill value={approval.status} />
                </div>
                <p className="muted">
                  client: {approval.client_name || clientNamesById.get(approval.client_id || '') || 'Client'} · onboarding: {approval.instance_name || 'Onboarding instance'} · owner: {approvalOwnerLabel}
                </p>
                <p className="muted">
                  submitted: {approval.submitted_at ? formatDate(approval.submitted_at) : "-"} · assigned approver: {formatOwnerName(approval.assigned_approver_user_id, '-')}
                </p>
              </div>
              <div className="inline-actions" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
              {approval.client_id ? (
                <Link
                  className="button button-secondary"
                  href={`/onboarding-manager/clients/${approval.client_id}?instance=${approval.instance_id || ''}&step=${approval.step_instance_id}`}
                >
                  View Step
                </Link>
              ) : null}
              <input
                className="search-input"
                placeholder="notes (optional)"
                value={approvalNotes[approval.approval_id] || ""}
                onChange={(event) =>
                  setApprovalNotes((prev) => ({
                    ...prev,
                    [approval.approval_id]: event.target.value,
                  }))
                }
              />
              <button className="button button-primary" type="button" disabled={updatingApprovalId === approval.approval_id} onClick={() => updateApproval(approval, "approve")}>
                Approve
              </button>
              <button className="button button-secondary" type="button" disabled={updatingApprovalId === approval.approval_id} onClick={() => updateApproval(approval, "reject")}>
                Reject
              </button>
              </div>
            </div>
          );
        })}
      </article>

    </section>
  );
}
