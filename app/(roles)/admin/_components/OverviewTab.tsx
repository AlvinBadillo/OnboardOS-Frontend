type OverviewTabProps = {
  healthStatus: string;
  dbStatus: string;
  loadingCatalog: boolean;
  onRefreshCatalog: () => void;
  onGoClients: () => void;
  onGoTemplates: () => void;
};

export default function OverviewTab({
  healthStatus,
  dbStatus,
  loadingCatalog,
  onRefreshCatalog,
  onGoClients,
  onGoTemplates,
}: OverviewTabProps) {
  return (
    <section className="grid-2">
      <article className="card">
        <h3>Health</h3>
        <p>{healthStatus}</p>
      </article>
      <article className="card">
        <h3>Database</h3>
        <p>{dbStatus}</p>
      </article>
      <article className="card span-2">
        <h3>Quick Actions</h3>
        <div className="inline-actions">
          <button className="button button-primary" onClick={onRefreshCatalog}>
            {loadingCatalog ? 'Refreshing...' : 'Refresh Catalog'}
          </button>
          <button className="button button-secondary" onClick={onGoClients}>
            Create Client
          </button>
          <button className="button button-secondary" onClick={onGoTemplates}>
            Build Template
          </button>
        </div>
      </article>
    </section>
  );
}
