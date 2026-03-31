import { LoadingState } from '../../components/ui/page-states';

export default function AdminLoading() {
  return (
    <section className="stack route-loading-screen">
      <article className="card workspace-hero route-loading-card">
        <div className="workspace-hero-main">
          <div className="workspace-hero-copy">
            <div className="section-badge">
              <span className="section-dot is-live" aria-hidden="true" />
              <span>Workspace Transition</span>
            </div>
            <div className="workspace-hero-heading">
              <h2 className="display-title workspace-hero-title">
                Loading the next <span className="page-highlight">surface</span>
              </h2>
              <p className="workspace-hero-description">
                Holding the layout steady while the next admin view resolves.
              </p>
            </div>
          </div>
        </div>
      </article>
      <article className="card workspace-section">
        <LoadingState label="Loading workspace..." />
      </article>
    </section>
  );
}
