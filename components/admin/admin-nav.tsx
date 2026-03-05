import Link from 'next/link';

const links = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/clients', label: 'Clients' },
  { href: '/admin/templates', label: 'Onboarding Templates' },
  { href: '/admin/phases', label: 'Phase Template Catalog' },
  { href: '/admin/steps', label: 'Step Template Catalog' },
];

export default function AdminNav() {
  return (
    <nav className="tabs">
      {links.map((item) => (
        <Link key={item.href} href={item.href} className="tab-link">
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
