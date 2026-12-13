import { colorFor } from '@/lib/categoryStyle';
import { formatINR0 } from '@/lib/format';

export function CategoryBars({ rows, total }: { rows: Array<{ category: string; paise: number }>; total: number }) {
  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const pct = total ? Math.round((r.paise / total) * 100) : 0;
        return (
          <li key={r.category}>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className="font-medium">{r.category}</span>
              <span className="amount muted">{formatINR0(r.paise)} <span className="faint">· {pct}%</span></span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[var(--field)]" role="img" aria-label={`${r.category} ${pct} percent`}>
              <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 2)}%`, background: colorFor(r.category) }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
