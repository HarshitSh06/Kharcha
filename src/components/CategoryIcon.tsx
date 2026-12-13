import { ArrowLeftRight, Banknote, Clapperboard, GraduationCap, HeartPulse, MoreHorizontal, Receipt, ShoppingBag, ShoppingCart, Car, Utensils, CircleHelp } from 'lucide-react';
import { colorFor } from '@/lib/categoryStyle';

const ICONS = {
  'Food & Dining': Utensils, Groceries: ShoppingCart, Transport: Car, 'Bills & Utilities': Receipt, Shopping: ShoppingBag,
  Entertainment: Clapperboard, Health: HeartPulse, Transfers: ArrowLeftRight, Education: GraduationCap, Other: MoreHorizontal,
} as const;

export function CategoryIcon({ category, cash, size = 20 }: { category: string | null; cash?: boolean; size?: number }) {
  const Icon = category ? (ICONS as Record<string, typeof Banknote>)[category] ?? MoreHorizontal : cash ? Banknote : CircleHelp;
  const color = category ? colorFor(category) : 'var(--ink-3)';
  return (
    <span className="grid size-11 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${color} 20%, transparent)`, color, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 30%, transparent)` }}>
      <Icon size={size} strokeWidth={2} aria-hidden />
    </span>
  );
}
