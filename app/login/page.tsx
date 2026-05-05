'use client';

import { FormEvent, Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { useAuth } from '../../components/providers/dev-user-context';
import { normalizeErrorMessage } from '../../lib/api';
import { workspaceForUser } from '../../lib/workspace-access';
import { ApiError } from '../../types';

function safeNextPath(raw: string) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '';
  return raw;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { initialized, isAuthenticated, user, login, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const nextPath = useMemo(() => safeNextPath(searchParams.get('next') || ''), [searchParams]);

  useEffect(() => {
    if (!initialized || !isAuthenticated) return;
    const destination = nextPath || workspaceForUser(user)?.href || '/access-denied';
    router.replace(destination);
  }, [initialized, isAuthenticated, nextPath, router, user]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      const loggedIn = await login(email, password);
      const destination = nextPath || workspaceForUser(loggedIn)?.href || '/access-denied';
      router.replace(destination);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError('Invalid email or password.');
        return;
      }
      const msg = normalizeErrorMessage(err);
      setError(msg.description || msg.title);
    }
  }

  return (
    <main className="login-page">
      <section className="login-shell">
        <div className="login-intro">
          <p className="eyebrow">Medido Health</p>
          <h1>Onboarding Workspace</h1>
          <p className="login-copy">
            Sign in with your assigned workspace account. Access is role-based and managed by the backend.
          </p>
          <div className="login-notes">
            <div>
              <strong>Secure session</strong>
              <span>HttpOnly cookie restored automatically on refresh.</span>
            </div>
            <div>
              <strong>Role-aware access</strong>
              <span>Each workspace only opens for permitted roles.</span>
            </div>
            <div>
              <strong>No public signup</strong>
              <span>Accounts are provisioned by an administrator.</span>
            </div>
          </div>
        </div>

        <article className="login-panel" aria-labelledby="login-title">
          <div className="login-panel-header">
            <p className="login-kicker">Sign in</p>
            <h2 id="login-title">Use your workspace credentials</h2>
            <p className="muted">Enter the email and password issued for your role.</p>
          </div>

          <form className="stack" onSubmit={onSubmit}>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>

            <label className="field">
              <span>Password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>

            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}

            <button className="button button-primary login-submit" type="submit" disabled={loading}>
              {loading ? 'Signing in...' : 'Log in'}
            </button>
          </form>
        </article>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="login-page"><p className="muted">Loading login...</p></main>}>
      <LoginForm />
    </Suspense>
  );
}
