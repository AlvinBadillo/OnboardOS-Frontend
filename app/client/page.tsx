import Link from 'next/link';

import { AdminPageIntro } from '../../components/admin/admin-primitives';

export default function ClientLandingPage() {
  return (
    <section className="stack">
      <AdminPageIntro
        label="Client Workspace"
        title="Client Dashboard"
        description="Open your client-specific onboarding workspace using a client ID."
      />
      <article className="card workspace-section stack-sm">
        <h3>How to open a client view</h3>
        <p className="muted">
          Use the route format <code>/client/&lt;client_id&gt;</code>. Example:
        </p>
        <p>
          <Link href="/client/example-client-id" className="button button-secondary">
            /client/example-client-id
          </Link>
        </p>
      </article>
    </section>
  );
}
