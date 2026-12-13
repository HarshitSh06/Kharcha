'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Banknote, Home, Receipt, Settings } from 'lucide-react';

const ITEMS = [
  { href: '/', label: 'Home', Icon: Home },
  { href: '/transactions', label: 'Activity', Icon: Receipt },
  { href: '/cash', label: 'Cash', Icon: Banknote },
  { href: '/settings', label: 'Settings', Icon: Settings },
];

export function BottomNav() {
  const path = usePathname();
  if (path.startsWith('/unlock')) return null;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-[calc(0.75rem+var(--safe-b))] z-40 flex justify-center px-4">
      <ul className="glass glass-strong flex w-full max-w-sm items-center justify-between rounded-full p-1.5">
        {ITEMS.map(({ href, label, Icon }) => {
          const active = href === '/' ? path === '/' : path.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link href={href} aria-current={active ? 'page' : undefined}
                className={`press flex flex-col items-center gap-0.5 rounded-full py-2 text-[0.7rem] font-semibold ${active ? 'lens' : 'muted'}`}>
                <Icon size={21} strokeWidth={active ? 2.4 : 1.9} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
