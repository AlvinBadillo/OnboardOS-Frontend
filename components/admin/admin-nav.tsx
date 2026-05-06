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
  { href: '/admin', label: 'Dashboard', description: 'Overview and quick status', roles: ['medido_admin', 'client_admin', 'medido_onboarding_manager'] },
  { href: '/admin/users', label: 'Users', description: 'Application users and roles', roles: ['medido_admin', 'client_admin', 'medido_onboarding_manager'] },
  { href: '/admin/clients', label: 'Clients', description: 'Client records and onboarding', roles: ['medido_admin', 'client_admin', 'medido_onboarding_manager'] },
  { href: '/onboarding-manager', label: 'Medido Onboarding Manager', description: 'Cross-client status and assignments', roles: ['medido_admin', 'client_admin', 'medido_onboarding_manager'] },
  { href: '/admin/templates', label: 'Templates', description: 'Onboarding template library', roles: ['medido_admin', 'medido_onboarding_manager'] },
  { href: '/admin/phases', label: 'Phases', description: 'Reusable phase catalog', roles: ['medido_admin', 'medido_onboarding_manager'] },
  { href: '/admin/steps', label: 'Steps', description: 'Reusable task catalog', roles: ['medido_admin', 'medido_onboarding_manager'] },
];

export default function AdminNav() {
  const pathname = usePathname();
  const { theme, ready, toggleTheme } = useTheme();
  const { user } = useAuth();
  const roleSet = new Set(user?.roles || []);
  const visibleLinks = links.filter((item) => !item.roles || item.roles.some((role) => roleSet.has(role)));

  function isActive(href: string) {
    if (href === '/admin') return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <p className="sidebar-brand-eyebrow">Workspace</p>
        <p className="sidebar-brand-title">Medido Admin</p>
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
        <p className="sidebar-footer-note">Minimalist Modern system applied across the admin workspace.</p>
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
