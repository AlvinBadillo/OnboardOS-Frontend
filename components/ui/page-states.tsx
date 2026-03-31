export function LoadingState({ label }: { label: string }) {
  return (
    <div className="loading-panel" aria-live="polite">
      <div className="loading-panel-orbit" aria-hidden="true">
        <span className="loading-panel-core" />
        <span className="loading-panel-ring loading-panel-ring-a" />
        <span className="loading-panel-ring loading-panel-ring-b" />
      </div>
      <div className="loading-panel-copy">
        <p className="workspace-note">{label}</p>
        <p className="muted">Preparing the next workspace view and syncing the latest records.</p>
      </div>
      <div className="loading-panel-bars" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

export function EmptyState({ label }: { label: string }) {
  return (
    <div className="empty-panel">
      <p className="workspace-note">{label}</p>
    </div>
  );
}

export function ErrorState({ title, description }: { title: string; description: string }) {
  return (
    <article className="card blocked">
      <h3>{title}</h3>
      <p className="muted">{description}</p>
    </article>
  );
}
