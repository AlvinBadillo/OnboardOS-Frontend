'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/clients', label: 'Clients' },
  { href: '/admin/templates', label: 'Onboarding Templates' },
  { href: '/admin/phases', label: 'Phase Template Catalog' },
  { href: '/admin/steps', label: 'Step Template Catalog' },
];

export default function AdminNav() {
  const pathname = usePathname();

  function isActive(href: string) {
    if (href === '/admin') return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <nav className="tabs">
      {links.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={`tab-link ${isActive(item.href) ? 'active' : ''}`}
          aria-current={isActive(item.href) ? 'page' : undefined}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
