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
    label: 'Client Detail',
    activeWhen: (pathname: string) => pathname.startsWith('/onboarding-manager/clients/'),
  },
  {
    label: 'Admin Dashboard',
    href: '/admin',
    activeWhen: (pathname: string) => pathname === '/admin',
  },
];

export default function ManagerContextNav() {
  const pathname = usePathname();

  return (
    <nav className="context-bar" aria-label="Onboarding Manager Workspace">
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

