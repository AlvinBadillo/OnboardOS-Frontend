'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams, usePathname } from 'next/navigation';

import { AdminPageIntro, AdminStatusPill } from '../../../../components/admin/admin-primitives';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import { LoadingState } from '../../../../components/ui/page-states';
import { apiRequest, normalizeErrorMessage } from '../../../../lib/api';
import { StepTemplate } from '../../../../types';

export default function StepDetailPage() {
  const { step_template_id } = useParams<{ step_template_id: string }>();
  const pathname = usePathname();
  const { userId } = useDevUser();
  const { notify } = useToast();
  const workspaceBase = pathname.startsWith('/onboarding-manager') ? '/onboarding-manager' : '/admin';
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<StepTemplate | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const result = await apiRequest<StepTemplate>({
          path: `/step-templates/${encodeURIComponent(step_template_id)}`,
          userId,
        });
        setStep(result);
      } catch (error) {
        const msg = normalizeErrorMessage(error);
        notify({ kind: 'error', title: msg.title, description: msg.description });
        setStep(null);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [step_template_id, userId, notify]);

  if (loading) return <LoadingState label="Loading step details..." />;

  if (!step) {
    return (
      <article className="card blocked">
        <h3>Step details unavailable</h3>
        <p className="muted">Could not load this reusable step template.</p>
      </article>
    );
  }

  return (
    <section className="stack">
      <AdminPageIntro
        label="Step Detail"
        title={step.name}
        description={`${step.template_name} · ${step.phase_name} · step ${step.step_order}`}
        actions={(
          <>
            <Link href={`${workspaceBase}/phases/${encodeURIComponent(step.phase_template_id)}`} className="button button-secondary">
              Back to Phase
            </Link>
            <Link href={`${workspaceBase}/steps`} className="button button-secondary">Step Catalog</Link>
          </>
        )}
        metrics={(
          <>
            <div className="workspace-metric-chip">
              <span>mandatory</span>
              <strong>{step.is_mandatory ? 'Yes' : 'No'}</strong>
              <span>default requirement flag</span>
            </div>
            <div className="workspace-metric-chip">
              <span>approval</span>
              <strong>{step.requires_approval ? 'Yes' : 'No'}</strong>
              <span>approval required before completion</span>
            </div>
            <div className="workspace-metric-chip">
              <span>attachment</span>
              <strong>{step.requires_attachment ? 'Yes' : 'No'}</strong>
              <span>evidence upload required</span>
            </div>
          </>
        )}
      />

      <article className="card workspace-section">
        <div className="workspace-section-header">
          <div className="workspace-section-heading">
            <h3>Reusable Step</h3>
            <p className="workspace-section-copy">
              This metadata is copied into future onboarding instances created from this template.
            </p>
          </div>
          <div className="inline-actions">
            {step.is_mandatory ? <AdminStatusPill value="mandatory" /> : null}
            {step.requires_approval ? <AdminStatusPill value="approval" /> : null}
            {step.requires_attachment ? <AdminStatusPill value="attachment" /> : null}
          </div>
        </div>
        <div className="workspace-detail-grid">
          <div className="panel subtle">
            <span>Parent Template</span>
            <strong>{step.template_name}</strong>
          </div>
          <div className="panel subtle">
            <span>Parent Phase</span>
            <strong>{step.phase_name}</strong>
          </div>
          <div className="panel subtle">
            <span>Step Order</span>
            <strong>{step.step_order}</strong>
          </div>
        </div>
        {step.description ? <p className="muted">{step.description}</p> : null}
      </article>
    </section>
  );
}
