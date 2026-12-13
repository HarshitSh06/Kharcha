'use client';
import { ArrowDownToLine, Landmark, Scale, Banknote } from 'lucide-react';
import { openQuickCash } from '@/lib/events';

export function CashActions() {
  const items = [
    { kind: 'EXPENSE', label: 'Spent', Icon: Banknote }, { kind: 'INCOME', label: 'Received', Icon: ArrowDownToLine },
    { kind: 'ATM_WITHDRAWAL', label: 'ATM', Icon: Landmark }, { kind: 'ADJUSTMENT', label: 'Adjust', Icon: Scale },
  ] as const;
  return (
    <div className="grid grid-cols-4 gap-2">
      {items.map(({ kind, label, Icon }) => (
        <button key={kind} onClick={() => openQuickCash(kind)} className="glass-inset press flex flex-col items-center gap-1.5 py-3 text-xs font-semibold">
          <Icon size={22} aria-hidden /> {label}
        </button>
      ))}
    </div>
  );
}
