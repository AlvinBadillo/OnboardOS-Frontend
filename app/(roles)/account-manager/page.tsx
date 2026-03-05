import Link from 'next/link';

export default function AccountManagerPage() {
  return (
    <main className="app-shell">
      <section className="card">
        <h1>Account Manager Workspace</h1>
        <p className="muted">Role route scaffolded for future feature separation.</p>
        <div className="inline-actions" style={{ marginTop: '0.8rem' }}>
          <Link href="/admin" className="button button-secondary">Go to Admin</Link>
        </div>
      </section>
    </main>
  );
}
