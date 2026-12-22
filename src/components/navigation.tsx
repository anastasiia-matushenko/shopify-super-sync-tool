'use client';

import {
  ArrowDownUp,
  Boxes,
  ChartNoAxesCombined,
  Download,
  Link2,
  ShoppingBag,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { href: '/', label: 'Overview', icon: ChartNoAxesCombined },
  { href: '/catalog', label: 'Catalog', icon: Boxes },
  { href: '/exports', label: 'Exports', icon: Download },
  { href: '/orders', label: 'Orders', icon: ShoppingBag },
  { href: '/connections', label: 'Connections', icon: Link2 },
];

export function Navigation() {
  const pathname = usePathname();

  return (
    <aside className="nav-shell">
      <Link href="/" className="brand">
        <span className="brand-icon">
          <ArrowDownUp size={19} aria-hidden />
        </span>
        Sync Console
      </Link>
      <nav aria-label="Main navigation" className="nav-list">
        {items.map(({ href, label, icon: Icon }) => {
          const active =
            pathname === href ||
            (href !== '/' && pathname.startsWith(`${href}/`));

          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className="nav-link"
            >
              <Icon size={18} strokeWidth={1.8} aria-hidden />{' '}
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
