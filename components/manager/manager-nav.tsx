'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useAuth } from '../providers/dev-user-context';
import { useTheme } from '../providers/theme-provider';

const links: Array<{
  href: string;
  label: string;
  description: string;
  roles?: string[];
}> = [
  { href: '/onboarding-manager', label: 'Queue', description: 'Assigned and unassigned client onboarding', roles: ['medido_admin', 'client_admin', 'medido_onboarding_manager'] },
  { href: '/onboarding-manager/clients', label: 'Clients', description: 'Client records and onboarding', roles: ['medido_admin', 'client_admin', 'medido_onboarding_manager'] },
  { href: '/onboarding-manager/templates', label: 'Templates', description: 'Create onboarding templates', roles: ['medido_admin', 'medido_onboarding_manager'] },
  { href: '/onboarding-manager/phases', label: 'Phases', description: 'Create reusable phase templates', roles: ['medido_admin', 'medido_onboarding_manager'] },
  { href: '/onboarding-manager/steps', label: 'Steps', description: 'Create reusable step templates', roles: ['medido_admin', 'medido_onboarding_manager'] },
  { href: '/onboarding-manager/users', label: 'Users', description: 'Create non-admin operators', roles: ['medido_admin', 'medido_onboarding_manager'] },
];

export default function ManagerNav() {
  const pathname = usePathname();
  const { theme, ready, toggleTheme } = useTheme();
  const { user } = useAuth();
  const roleSet = new Set(user?.roles || []);
  const visibleLinks = links.filter((item) => !item.roles || item.roles.some((role) => roleSet.has(role)));

  function isActive(href: string) {
    if (href === '/onboarding-manager') return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <p className="sidebar-brand-eyebrow">Workspace</p>
        <p className="sidebar-brand-title">Medido Onboarding Manager</p>
      </div>
      <p className="sidebar-title">Navigation</p>
      <nav className="sidebar-nav">
        {visibleLinks.map((item, index) => (
          <Link
            key={item.href}
            href={item.href}
            className={`sidebar-link ${isActive(item.href) ? 'active' : ''}`}
            aria-current={isActive(item.href) ? 'page' : undefined}
          >
            <span className="sidebar-link-title-row">
              <span className="sidebar-link-title">{item.label}</span>
              <span className="sidebar-link-index">{String(index + 1).padStart(2, '0')}</span>
            </span>
            <span className="sidebar-link-description">{item.description}</span>
          </Link>
        ))}
      </nav>
      <div className="sidebar-footer">
        <p className="sidebar-footer-note">Focused dashboard for onboarding ownership, status, and assignment control.</p>
        <button type="button" className="sidebar-theme-toggle" onClick={toggleTheme}>
          <span className="sidebar-theme-toggle-icon" aria-hidden="true">
            {theme === 'dark' ? '☀' : '☾'}
          </span>
          <span>{ready ? (theme === 'dark' ? 'Switch to Light' : 'Switch to Dark') : 'Toggle Theme'}</span>
        </button>
      </div>
    </aside>
  );
}
