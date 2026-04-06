'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from '../providers/theme-provider';

const links = [
  { href: '/admin', label: 'Dashboard', description: 'Overview and quick status' },
  { href: '/admin/users', label: 'Users', description: 'Application users and roles' },
  { href: '/admin/clients', label: 'Clients', description: 'Client records and onboarding' },
  { href: '/onboarding-manager', label: 'Onboarding Manager', description: 'Cross-client status and assignments' },
  { href: '/admin/templates', label: 'Templates', description: 'Onboarding template library' },
  { href: '/admin/phases', label: 'Phases', description: 'Reusable phase catalog' },
  { href: '/admin/steps', label: 'Steps', description: 'Reusable task catalog' },
];

export default function AdminNav() {
  const pathname = usePathname();
  const { theme, ready, toggleTheme } = useTheme();

  function isActive(href: string) {
    if (href === '/admin') return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <p className="sidebar-brand-eyebrow">Workspace</p>
        <p className="sidebar-brand-title">Onboarding Admin</p>
      </div>
      <p className="sidebar-title">Navigation</p>
      <nav className="sidebar-nav">
        {links.map((item, index) => (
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
