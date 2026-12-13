import Link from 'next/link';
import { Banknote, Smartphone } from 'lucide-react';
import { prisma } from '@/lib/db';
import { cashBalancePaise } from '@/lib/cash';
import { formatINR, formatINR0, istMonthRange } from '@/lib/format';
import { toView } from '@/lib/serialize';
import { colorFor } from '@/lib/categoryStyle';
import { CategoryBars } from '@/components/CategoryBars';
import { TransactionList } from '@/components/TransactionList';
import { EmptyActions } from '@/components/EmptyActions';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const { start, end, label } = istMonthRange();
  const inMonth = { occurredAt: { gte: start, lt: end }, excludeFromTotals: false };

  const [spend, income, byCat, recent, cash, uncategorized, total] = await Promise.all([
    prisma.transaction.aggregate({ _sum: { amountPaise: true }, where: { ...inMonth, direction: 'DEBIT' } }),
    prisma.transaction.aggregate({ _sum: { amountPaise: true }, where: { ...inMonth, direction: 'CREDIT' } }),
    prisma.transaction.groupBy({ by: ['category'], _sum: { amountPaise: true }, where: { ...inMonth, direction: 'DEBIT' }, orderBy: { _sum: { amountPaise: 'desc' } } }),
    prisma.transaction.findMany({ orderBy: { occurredAt: 'desc' }, take: 6 }),
    cashBalancePaise(),
    prisma.transaction.count({ where: { category: null, excludeFromTotals: false } }),
    prisma.transaction.count(),
  ]);

  const spent = spend._sum.amountPaise ?? 0;
  const rows = byCat.map((r) => ({ category: r.category ?? 'Uncategorized', paise: r._sum.amountPaise ?? 0 }));

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between px-1">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Kharcha</h1>
          <p className="muted text-sm">{label}</p>
        </div>
        {uncategorized > 0 && <Link href="/transactions?cat=none" className="chip press">{uncategorized} to sort</Link>}
      </header>

      {total === 0 ? (
        <section className="glass space-y-4 p-6">
          <h2 className="text-lg font-semibold">Nothing captured yet</h2>
          <p className="muted text-sm">Connect UPI so payments appear on their own, or log a cash expense to see how it works.</p>
          <EmptyActions />
        </section>
      ) : (
        <>
          <section className="glass space-y-4 p-5" aria-label="This month">
            <div>
              <p className="muted text-sm">Spent this month</p>
              <p className="amount text-[2.6rem] leading-tight font-semibold">{formatINR(spent)}</p>
            </div>
            {rows.length > 0 && (
              <div className="flex h-3 overflow-hidden rounded-full bg-[var(--field)]" role="img" aria-label="Spending split by category">
                {rows.map((r) => <span key={r.category} style={{ width: `${(r.paise / spent) * 100}%`, background: colorFor(r.category) }} />)}
              </div>
            )}
            <dl className="grid grid-cols-2 gap-3">
              <div className="glass-inset p-3"><dt className="muted text-xs">Received</dt><dd className="amount credit mt-0.5 text-lg font-semibold">{formatINR0(income._sum.amountPaise ?? 0)}</dd></div>
              <Link href="/cash" className="glass-inset press block p-3"><dt className="muted flex items-center gap-1 text-xs"><Banknote size={13} aria-hidden /> Cash in hand</dt><dd className="amount mt-0.5 text-lg font-semibold">{formatINR0(cash)}</dd></Link>
            </dl>
          </section>

          {rows.length > 0 && (
            <section className="glass space-y-4 p-5">
              <h2 className="font-semibold">Where it went</h2>
              <CategoryBars rows={rows.slice(0, 6)} total={spent} />
            </section>
          )}

          <section aria-label="Recent activity">
            <div className="mb-2 flex items-center justify-between px-2">
              <h2 className="font-semibold">Recent</h2>
              <Link href="/transactions" className="muted text-sm underline-offset-2 hover:underline">See all</Link>
            </div>
            <TransactionList txs={recent.map(toView)} grouped={false} />
          </section>

          <Link href="/settings/upi-sync" className="glass press flex items-center gap-3 p-4 text-sm">
            <Smartphone size={20} aria-hidden /> <span className="flex-1"><b className="font-semibold">UPI Sync</b><span className="muted block">Webhook, token and test simulator</span></span>
          </Link>
        </>
      )}
    </div>
  );
}
