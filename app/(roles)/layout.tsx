import Link from 'next/link';
import { ReactNode } from 'react';

export default function RolesLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="rolebar">
        <div className="rolebar-inner">
          <p className="rolebar-title">Role Workspaces</p>
          <nav className="rolebar-nav">
            <Link href="/admin">Admin</Link>
            <Link href="/account-manager">Account Manager</Link>
            <Link href="/onboarding-manager">Onboarding Manager</Link>
          </nav>
        </div>
      </header>
      {children}
    </>
  );
}
