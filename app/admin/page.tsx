'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { useDevUser } from '../../components/providers/dev-user-context';
import { useToast } from '../../components/providers/toast-context';
import CopyIdButton from '../../components/ui/copy-id-button';
import { LoadingState } from '../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { Client, OnboardingTemplate, PhaseTemplate, StepTemplate } from '../../types';

const CLIENT_SAMPLE_LIMIT = 12;
const TEMPLATE_SAMPLE_LIMIT = 12;
const PREVIEW_LIMIT = 4;

type DashboardState = {
  clients: Client[];
  templates: OnboardingTemplate[];
  phaseTemplates: PhaseTemplate[];
  stepTemplates: StepTemplate[];
};

type MetricCardProps = {
  label: string;
  value: string;
  detail: string;
  tone?: 'default' | 'accent';
};

function normalizeStatus(value?: string | null) {
  return (value || 'unknown').toLowerCase();
}

function formatAverage(total: number, count: number) {
  if (count === 0) return '0.0';
  return (total / count).toFixed(1);
}

function SectionBadge({ label, pulse = false }: { label: string; pulse?: boolean }) {
  return (
    <div className="dashboard-section-badge">
      <span className={`dashboard-section-dot ${pulse ? 'is-live' : ''}`} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function MetricCard({ label, value, detail, tone = 'default' }: MetricCardProps) {
  return (
    <article className="card dashboard-metric-card" data-tone={tone}>
      <p className="dashboard-metric-label">{label}</p>
      <div className="dashboard-metric-value-row">
        <strong className="dashboard-metric-value">{value}</strong>
        <span className="dashboard-metric-marker" aria-hidden="true" />
      </div>
      <p className="dashboard-metric-detail">{detail}</p>
    </article>
  );
}

function StatusPill({ value }: { value?: string | null }) {
  const normalized = normalizeStatus(value);

  return (
    <span className="dashboard-status-pill" data-status={normalized}>
      {normalized.replace(/_/g, ' ')}
    </span>
  );
}

export default function AdminDashboardPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<DashboardState>({
    clients: [],
    templates: [],
    phaseTemplates: [],
    stepTemplates: [],
  });

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [clientsRes, templatesRes, phasesRes, stepsRes] = await Promise.allSettled([
        apiRequest<Client[]>({
          path: '/clients',
          userId,
          query: { limit: CLIENT_SAMPLE_LIMIT, offset: 0 },
        }),
        apiRequest<OnboardingTemplate[]>({
          path: '/onboarding-templates',
          userId,
          query: { limit: TEMPLATE_SAMPLE_LIMIT, offset: 0 },
        }),
        apiRequest<PhaseTemplate[]>({ path: '/phase-templates', userId }),
        apiRequest<StepTemplate[]>({ path: '/step-templates', userId }),
      ]);

      if (clientsRes.status === 'rejected') {
        const msg = normalizeErrorMessage(clientsRes.reason);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
      if (templatesRes.status === 'rejected') {
        const msg = normalizeErrorMessage(templatesRes.reason);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
      if (phasesRes.status === 'rejected') {
        const msg = normalizeErrorMessage(phasesRes.reason);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }
      if (stepsRes.status === 'rejected') {
        const msg = normalizeErrorMessage(stepsRes.reason);
        notify({ kind: 'error', title: msg.title, description: msg.description });
      }

      setState({
        clients: clientsRes.status === 'fulfilled' ? clientsRes.value : [],
        templates: templatesRes.status === 'fulfilled' ? templatesRes.value : [],
        phaseTemplates: phasesRes.status === 'fulfilled' ? phasesRes.value : [],
        stepTemplates: stepsRes.status === 'fulfilled' ? stepsRes.value : [],
      });
      setLoading(false);
    }

    load();
  }, [userId, notify]);

  const draftClientCount = useMemo(
    () => state.clients.filter((item) => normalizeStatus(item.status) === 'draft').length,
    [state.clients],
  );
  const activeClientCount = useMemo(
    () => state.clients.filter((item) => normalizeStatus(item.status) === 'active').length,
    [state.clients],
  );
  const publishedTemplateCount = useMemo(
    () => state.templates.filter((item) => normalizeStatus(item.status) === 'published').length,
    [state.templates],
  );
  const draftTemplateCount = useMemo(
    () => state.templates.filter((item) => normalizeStatus(item.status) === 'draft').length,
    [state.templates],
  );
  const totalPhaseSteps = useMemo(
    () => state.phaseTemplates.reduce((sum, item) => sum + item.step_count, 0),
    [state.phaseTemplates],
  );
  const mandatoryStepCount = useMemo(
    () => state.stepTemplates.filter((item) => item.is_mandatory).length,
    [state.stepTemplates],
  );
  const approvalStepCount = useMemo(
    () => state.stepTemplates.filter((item) => item.requires_approval).length,
    [state.stepTemplates],
  );
  const attachmentStepCount = useMemo(
    () => state.stepTemplates.filter((item) => item.requires_attachment).length,
    [state.stepTemplates],
  );
  const recentClients = useMemo(() => state.clients.slice(0, PREVIEW_LIMIT), [state.clients]);
  const recentTemplates = useMemo(() => state.templates.slice(0, PREVIEW_LIMIT), [state.templates]);
  const phaseHighlights = useMemo(
    () =>
      [...state.phaseTemplates]
        .sort((left, right) => right.step_count - left.step_count)
        .slice(0, 3),
    [state.phaseTemplates],
  );
  const stepHighlights = useMemo(() => {
    const prioritized = state.stepTemplates.filter(
      (item) => item.requires_approval || item.requires_attachment,
    );
    return (prioritized.length > 0 ? prioritized : state.stepTemplates).slice(0, 3);
  }, [state.stepTemplates]);

  if (loading) return <LoadingState label="Loading dashboard..." />;

  return (
    <section className="stack dashboard-stack">
      <article className="card dashboard-hero">
        <div className="dashboard-hero-copy">
          <SectionBadge label="Dashboard Command" pulse />
          <div className="dashboard-hero-heading-block">
            <h2 className="dashboard-display-title dashboard-hero-title">
              Onboarding workspace <span className="dashboard-gradient-text">overview</span>
            </h2>
            <p className="dashboard-hero-description">
              Monitor live client movement, launch published templates, and keep the reusable library in view from one cleaner control surface.
            </p>
          </div>

          <div className="dashboard-hero-actions">
            <Link href="/admin/clients" className="button dashboard-cta-primary">
              <span>View Clients</span>
              <span className="dashboard-cta-arrow" aria-hidden="true">
                ↗
              </span>
            </Link>
            <Link href="/admin/templates" className="button dashboard-cta-secondary">
              View Templates
            </Link>
          </div>

          <div className="dashboard-hero-meta" aria-label="Dashboard snapshot summary">
            <div className="dashboard-hero-meta-item">
              <span>client sample</span>
              <strong>{state.clients.length}</strong>
            </div>
            <div className="dashboard-hero-meta-item">
              <span>template sample</span>
              <strong>{state.templates.length}</strong>
            </div>
            <div className="dashboard-hero-meta-item">
              <span>reusable assets</span>
              <strong>{state.phaseTemplates.length + state.stepTemplates.length}</strong>
            </div>
          </div>
        </div>

        <div className="dashboard-hero-visual" aria-hidden="true">
          <div className="dashboard-hero-visual-shell">
            <div className="dashboard-hero-visual-lead">
              <p className="dashboard-panel-label">Workspace Pulse</p>
              <strong>{publishedTemplateCount} templates ready to launch</strong>
              <p className="dashboard-hero-visual-note">
                {draftClientCount} draft clients waiting, {activeClientCount} active accounts in motion, and {draftTemplateCount} templates still in draft.
              </p>
            </div>

            <div className="dashboard-hero-mini-grid">
              <div>
                <span>Draft Clients</span>
                <strong>{draftClientCount}</strong>
              </div>
              <div>
                <span>Published</span>
                <strong>{publishedTemplateCount}</strong>
              </div>
              <div>
                <span>Phase Avg</span>
                <strong>{formatAverage(totalPhaseSteps, state.phaseTemplates.length)}</strong>
              </div>
              <div>
                <span>Mandatory</span>
                <strong>{mandatoryStepCount}</strong>
              </div>
            </div>
          </div>
        </div>
      </article>

      <div className="dashboard-metrics-grid">
        <MetricCard
          label="Clients"
          value={String(state.clients.length)}
          detail={`${draftClientCount} draft and ${activeClientCount} active across the current dashboard sample.`}
          tone="accent"
        />
        <MetricCard
          label="Templates"
          value={String(state.templates.length)}
          detail={`${publishedTemplateCount} published and ${draftTemplateCount} draft in the current sample window.`}
        />
        <MetricCard
          label="Phase Templates"
          value={String(state.phaseTemplates.length)}
          detail={`${formatAverage(totalPhaseSteps, state.phaseTemplates.length)} average steps per reusable phase template.`}
        />
        <MetricCard
          label="Step Templates"
          value={String(state.stepTemplates.length)}
          detail={`${mandatoryStepCount} mandatory, ${approvalStepCount} approval-based, ${attachmentStepCount} attachment-ready.`}
        />
      </div>

      <article className="card dashboard-operations">
        <div className="dashboard-operations-header">
          <div>
            <SectionBadge label="Operational Pulse" pulse={recentClients.length > 0 || recentTemplates.length > 0} />
            <h3 className="dashboard-display-title dashboard-section-title">
              Recent workstreams and reusable catalog signals
            </h3>
            <p className="dashboard-section-copy">
              The dashboard keeps recent client and template movement visible while
              surfacing where your reusable onboarding building blocks are strongest.
            </p>
          </div>

          <div className="dashboard-summary-strip">
            <div>
              <span>ready to launch</span>
              <strong>{publishedTemplateCount}</strong>
            </div>
            <div>
              <span>draft clients</span>
              <strong>{draftClientCount}</strong>
            </div>
            <div>
              <span>catalog pieces</span>
              <strong>{state.phaseTemplates.length + state.stepTemplates.length}</strong>
            </div>
          </div>
        </div>

        <div className="dashboard-operations-layout">
          <div className="dashboard-operations-streams">
            <section className="dashboard-stream-card">
              <div className="dashboard-panel-header">
                <div>
                  <p className="dashboard-panel-label">Client Feed</p>
                  <h3>Recent Clients</h3>
                </div>
                <Link href="/admin/clients" className="dashboard-inline-link">
                  View Clients
                </Link>
              </div>

              {recentClients.length === 0 ? (
                <p className="dashboard-empty-state">
                  No clients were returned in the current dashboard sample.
                </p>
              ) : (
                recentClients.map((item) => (
                  <div className="dashboard-entity-row" key={item.client_id}>
                    <div className="dashboard-entity-copy">
                      <div className="dashboard-entity-heading">
                        <p className="dashboard-entity-title">{item.name}</p>
                        <StatusPill value={item.status} />
                      </div>
                      <p className="dashboard-entity-detail">{formatDate(item.created_at)}</p>
                      {item.primary_contact_email ? (
                        <p className="dashboard-entity-detail">{item.primary_contact_email}</p>
                      ) : null}
                    </div>
                    <div className="inline-actions dashboard-entity-actions">
                      <CopyIdButton value={item.client_id} />
                      <Link href={`/admin/clients/${item.client_id}`} className="button button-ghost">
                        Details
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </section>

            <section className="dashboard-stream-card">
              <div className="dashboard-panel-header">
                <div>
                  <p className="dashboard-panel-label">Template Feed</p>
                  <h3>Recent Templates</h3>
                </div>
                <Link href="/admin/templates" className="dashboard-inline-link">
                  View Templates
                </Link>
              </div>

              {recentTemplates.length === 0 ? (
                <p className="dashboard-empty-state">
                  No templates were returned in the current dashboard sample.
                </p>
              ) : (
                recentTemplates.map((item) => (
                  <div className="dashboard-entity-row" key={item.template_id}>
                    <div className="dashboard-entity-copy">
                      <div className="dashboard-entity-heading">
                        <p className="dashboard-entity-title">{item.name}</p>
                        <StatusPill value={item.status || 'draft'} />
                      </div>
                      <p className="dashboard-entity-detail">
                        v{item.version} · {(item.category || 'general')} · {formatDate(item.created_at)}
                      </p>
                    </div>
                    <div className="inline-actions dashboard-entity-actions">
                      <CopyIdButton value={item.template_id} />
                      <Link
                        href={`/admin/templates/${encodeURIComponent(item.template_id)}`}
                        className="button button-ghost"
                      >
                        Details
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </section>
          </div>

          <div className="dashboard-operations-rail">
            <section className="dashboard-signal-card">
              <div className="dashboard-panel-header">
                <div>
                  <p className="dashboard-panel-label">Phase Catalog</p>
                  <h3>Structured delivery blocks</h3>
                </div>
                <Link href="/admin/phases" className="dashboard-inline-link">
                  View Phases
                </Link>
              </div>

              <div className="dashboard-signal-stat">
                <strong>{state.phaseTemplates.length}</strong>
                <span>reusable phases in the library</span>
              </div>

              {phaseHighlights.length === 0 ? (
                <p className="dashboard-empty-state">No phase templates available.</p>
              ) : (
                <div className="dashboard-mini-list">
                  {phaseHighlights.map((item) => (
                    <div className="dashboard-mini-row" key={item.phase_template_id}>
                      <div>
                        <p className="dashboard-mini-title">{item.name}</p>
                        <p className="dashboard-mini-detail">
                          {item.template_name} · {item.step_count} steps
                        </p>
                      </div>
                      <Link href={`/admin/phases/${item.phase_template_id}`} className="dashboard-inline-link">
                        Open
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="dashboard-signal-card dashboard-signal-card-featured">
              <div className="dashboard-panel-header">
                <div>
                  <p className="dashboard-panel-label">Step Catalog</p>
                  <h3>Requirement-rich tasks</h3>
                </div>
                <Link href="/admin/steps" className="dashboard-inline-link">
                  View Steps
                </Link>
              </div>

              <div className="dashboard-signal-stat">
                <strong>{state.stepTemplates.length}</strong>
                <span>step templates across every reusable phase</span>
              </div>

              <div className="dashboard-requirement-pills">
                <span className="dashboard-requirement-pill">mandatory {mandatoryStepCount}</span>
                <span className="dashboard-requirement-pill">approval {approvalStepCount}</span>
                <span className="dashboard-requirement-pill">attachment {attachmentStepCount}</span>
              </div>

              {stepHighlights.length === 0 ? (
                <p className="dashboard-empty-state">No step templates available.</p>
              ) : (
                <div className="dashboard-mini-list">
                  {stepHighlights.map((item) => (
                    <div className="dashboard-mini-row" key={item.step_template_id}>
                      <div>
                        <p className="dashboard-mini-title">{item.name}</p>
                        <p className="dashboard-mini-detail">
                          {item.template_name} · {item.phase_name}
                        </p>
                      </div>
                      <StatusPill value={item.requires_approval ? 'approval' : item.requires_attachment ? 'attachment' : 'mandatory'} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </article>
    </section>
  );
}
