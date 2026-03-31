'use client';

import { ReactNode } from 'react';

type AdminSectionBadgeProps = {
  label: string;
  pulse?: boolean;
};

type AdminPageIntroProps = {
  label: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  metrics?: ReactNode;
  pulse?: boolean;
};

type AdminStatusPillProps = {
  value?: string | null;
};

function normalizeAdminStatus(value?: string | null) {
  return (value || 'unknown').toLowerCase();
}

export function AdminSectionBadge({ label, pulse = false }: AdminSectionBadgeProps) {
  return (
    <div className="section-badge">
      <span className={`section-dot ${pulse ? 'is-live' : ''}`} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function AdminStatusPill({ value }: AdminStatusPillProps) {
  const normalized = normalizeAdminStatus(value);

  return (
    <span className="status-pill" data-status={normalized}>
      {normalized.replace(/_/g, ' ')}
    </span>
  );
}

export function AdminPageIntro({
  label,
  title,
  description,
  actions,
  metrics,
  pulse = false,
}: AdminPageIntroProps) {
  return (
    <article className="card workspace-hero">
      <div className="workspace-hero-main">
        <div className="workspace-hero-copy">
          <AdminSectionBadge label={label} pulse={pulse} />
          <div className="workspace-hero-heading">
            <h2 className="display-title workspace-hero-title">{title}</h2>
            {description ? <p className="workspace-hero-description">{description}</p> : null}
          </div>
        </div>
        {actions ? <div className="workspace-hero-actions">{actions}</div> : null}
      </div>
      {metrics ? <div className="workspace-hero-metrics">{metrics}</div> : null}
    </article>
  );
}
