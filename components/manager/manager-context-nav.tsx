'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  {
    label: 'Manager Queue',
    href: '/onboarding-manager',
    activeWhen: (pathname: string) => pathname === '/onboarding-manager',
  },
  {
    label: 'Clients',
    href: '/onboarding-manager/clients',
    activeWhen: (pathname: string) => pathname === '/onboarding-manager/clients',
  },
  {
    label: 'Templates',
    href: '/onboarding-manager/templates',
    activeWhen: (pathname: string) => pathname.startsWith('/onboarding-manager/templates'),
  },
  {
    label: 'Phases',
    href: '/onboarding-manager/phases',
    activeWhen: (pathname: string) => pathname.startsWith('/onboarding-manager/phases'),
  },
  {
    label: 'Steps',
    href: '/onboarding-manager/steps',
    activeWhen: (pathname: string) => pathname.startsWith('/onboarding-manager/steps'),
  },
  {
    label: 'Client Detail',
    activeWhen: (pathname: string) => pathname.startsWith('/onboarding-manager/clients/'),
  },
];

export default function ManagerContextNav() {
  const pathname = usePathname();

  return (
    <nav className="context-bar" aria-label="Medido Onboarding Manager Workspace">
      <div className="context-links">
        {links.map((item) => {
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
//comment so i can redeploy
