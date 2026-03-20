'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useDevUser } from '../../components/providers/dev-user-context';
import { useToast } from '../../components/providers/toast-context';
import CopyIdButton from '../../components/ui/copy-id-button';
import { EmptyState, LoadingState } from '../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { Client, OnboardingTemplate, PhaseTemplate, StepTemplate } from '../../types';

type DashboardState = {
  clientCountSample: number;
  templateCountSample: number;
  clients: Client[];
  templates: OnboardingTemplate[];
  phaseTemplates: PhaseTemplate[];
  stepTemplates: StepTemplate[];
};

export default function AdminDashboardPage() {
  const { userId } = useDevUser();
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<DashboardState>({
    clientCountSample: 0,
    templateCountSample: 0,
    clients: [],
    templates: [],
    phaseTemplates: [],
    stepTemplates: [],
  });

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [clientCountRes, templateCountRes, clientsRes, templatesRes, phasesRes, stepsRes] = await Promise.allSettled([
        apiRequest<Client[]>({ path: '/clients', userId, query: { limit: 1, offset: 0 } }),
        apiRequest<OnboardingTemplate[]>({
          path: '/onboarding-templates',
          userId,
          query: { limit: 1, offset: 0 },
        }),
        apiRequest<Client[]>({ path: '/clients', userId, query: { limit: 5, offset: 0 } }),
        apiRequest<OnboardingTemplate[]>({
          path: '/onboarding-templates',
          userId,
          query: { limit: 5, offset: 0 },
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
        clientCountSample: clientCountRes.status === 'fulfilled' ? clientCountRes.value.length : 0,
        templateCountSample: templateCountRes.status === 'fulfilled' ? templateCountRes.value.length : 0,
        clients: clientsRes.status === 'fulfilled' ? clientsRes.value : [],
        templates: templatesRes.status === 'fulfilled' ? templatesRes.value : [],
        phaseTemplates: phasesRes.status === 'fulfilled' ? phasesRes.value : [],
        stepTemplates: stepsRes.status === 'fulfilled' ? stepsRes.value : [],
      });
      setLoading(false);
    }

    load();
  }, [userId, notify]);

  if (loading) return <LoadingState label="Loading dashboard..." />;

  return (
    <section className="stack">
      <article className="card">
        <h2>Dashboard</h2>
        <p className="muted">Quick snapshot of clients, templates, and reusable building blocks.</p>
        <div className="stats-grid">
          <div className="stat-card"><p>Clients</p><strong>showing {state.clientCountSample} (limit=1)</strong></div>
          <div className="stat-card"><p>Templates</p><strong>showing {state.templateCountSample} (limit=1)</strong></div>
          <div className="stat-card"><p>Phase Templates</p><strong>{state.phaseTemplates.length}</strong></div>
          <div className="stat-card"><p>Step Templates</p><strong>{state.stepTemplates.length}</strong></div>
        </div>
      </article>

      <article className="card">
        <div className="inline-actions spread">
          <h3>Recent Clients</h3>
          <Link href="/admin/clients" className="button button-secondary">View Clients</Link>
        </div>
        {state.clients.length === 0 ? <EmptyState label="No clients on first page." /> : state.clients.map((item) => (
          <div className="list-row" key={item.client_id}>
            <div>
              <p className="row-title">{item.name}</p>
              <p className="muted">{item.status} · {formatDate(item.created_at)}</p>
            </div>
            <div className="inline-actions">
              <CopyIdButton value={item.client_id} />
              <Link href={`/admin/clients/${item.client_id}`} className="button button-ghost">Details</Link>
            </div>
          </div>
        ))}
      </article>

      <article className="card">
        <div className="inline-actions spread">
          <h3>Recent Templates</h3>
          <Link href="/admin/templates" className="button button-secondary">View Templates</Link>
        </div>
        {state.templates.length === 0 ? <EmptyState label="No templates on first page." /> : state.templates.map((item) => (
          <div className="list-row" key={item.template_id || item.name}>
            <div>
              <p className="row-title">{item.name}</p>
              <p className="muted">v{item.version} · {formatDate(item.created_at)}</p>
            </div>
            <div className="inline-actions">
              <CopyIdButton value={item.template_id} />
              <Link href={`/admin/templates/${encodeURIComponent(item.template_name || item.name || item.template_id)}`} className="button button-ghost">Details</Link>
            </div>
          </div>
        ))}
      </article>
    </section>
  );
}
