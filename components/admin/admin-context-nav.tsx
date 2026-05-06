'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

type ContextItem = {
  label: string;
  href?: string;
  activeWhen: (pathname: string) => boolean;
};

type ContextConfig = {
  title: string;
  items: ContextItem[];
};

const CONTEXT_BY_SECTION: Record<'dashboard' | 'users' | 'clients' | 'templates' | 'phases' | 'steps' | 'roles', ContextConfig> = {
  dashboard: {
    title: 'Dashboard Shortcuts',
    items: [
      {
        label: 'Overview',
        href: '/admin',
        activeWhen: (pathname) => pathname === '/admin',
      },
      {
        label: 'Client Directory',
        href: '/admin/clients',
        activeWhen: () => false,
      },
      {
        label: 'Template Library',
        href: '/admin/templates',
        activeWhen: () => false,
      },
    ],
  },
  users: {
    title: 'User Workspace',
    items: [
      {
        label: 'User Directory',
        href: '/admin/users',
        activeWhen: (pathname) => pathname.startsWith('/admin/users'),
      },
      {
        label: 'Client Directory',
        href: '/admin/clients',
        activeWhen: () => false,
      },
    ],
  },
  clients: {
    title: 'Client Workspace',
    items: [
      {
        label: 'Client List',
        href: '/admin/clients',
        activeWhen: (pathname) => pathname === '/admin/clients',
      },
      {
        label: 'Client Detail',
        activeWhen: (pathname) => pathname.startsWith('/admin/clients/'),
      },
      {
        label: 'Published Templates',
        href: '/admin/templates',
        activeWhen: () => false,
      },
    ],
  },
  templates: {
    title: 'Template Workspace',
    items: [
      {
        label: 'Template List',
        href: '/admin/templates',
        activeWhen: (pathname) => pathname === '/admin/templates',
      },
      {
        label: 'Create Template',
        href: '/admin/templates/new',
        activeWhen: (pathname) => pathname === '/admin/templates/new',
      },
      {
        label: 'Template Detail',
        activeWhen: (pathname) => pathname.startsWith('/admin/templates/') && pathname !== '/admin/templates/new',
      },
    ],
  },
  phases: {
    title: 'Phase Workspace',
    items: [
      {
        label: 'Phase Catalog',
        href: '/admin/phases',
        activeWhen: (pathname) => pathname === '/admin/phases',
      },
      {
        label: 'Phase Detail',
        activeWhen: (pathname) => pathname.startsWith('/admin/phases/'),
      },
      {
        label: 'Step Catalog',
        href: '/admin/steps',
        activeWhen: () => false,
      },
    ],
  },
  steps: {
    title: 'Step Workspace',
    items: [
      {
        label: 'Step Catalog',
        href: '/admin/steps',
        activeWhen: (pathname) => pathname.startsWith('/admin/steps'),
      },
      {
        label: 'Phase Catalog',
        href: '/admin/phases',
        activeWhen: () => false,
      },
    ],
  },
  roles: {
    title: 'Role Workspaces',
    items: [
      {
        label: 'Medido Onboarding Manager',
        href: '/onboarding-manager',
        activeWhen: (pathname) => pathname.startsWith('/onboarding-manager'),
      },
      {
        label: 'Client Admin',
        href: '/account-manager',
        activeWhen: (pathname) => pathname.startsWith('/account-manager'),
      },
      {
        label: 'Admin Dashboard',
        href: '/admin',
        activeWhen: (pathname) => pathname === '/admin',
      },
    ],
  },
};

function getSection(pathname: string): keyof typeof CONTEXT_BY_SECTION {
  if (pathname === '/admin') return 'dashboard';
  if (pathname.startsWith('/onboarding-manager') || pathname.startsWith('/account-manager')) return 'roles';
  if (pathname.startsWith('/admin/users')) return 'users';
  if (pathname.startsWith('/admin/clients')) return 'clients';
  if (pathname.startsWith('/admin/templates')) return 'templates';
  if (pathname.startsWith('/admin/phases')) return 'phases';
  return 'steps';
}

export default function AdminContextNav() {
  const pathname = usePathname();
  const section = getSection(pathname);
  const config = CONTEXT_BY_SECTION[section];

  return (
    <nav className="context-bar" aria-label={config.title}>
      <div className="context-links">
        {config.items.map((item) => {
          const active = item.activeWhen(pathname);
          if (!item.href) {
            return (
              <span key={item.label} className={`context-link context-chip ${active ? 'active' : ''}`}>
                {item.label}
              </span>
            );
          }

          return (
            <Link key={item.href} href={item.href} className={`context-link ${active ? 'active' : ''}`}>
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
