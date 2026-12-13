import { prisma } from '@/lib/db';
import { cashBalancePaise } from '@/lib/cash';
import { formatINR, formatINR0, istMonthRange } from '@/lib/format';
import { toView } from '@/lib/serialize';
import { TransactionList } from '@/components/TransactionList';
import { CashActions } from '@/components/CashActions';

export const dynamic = 'force-dynamic';

export default async function Cash() {
  const { start, end } = istMonthRange();
  const [balance, rows, spent, atm, variance] = await Promise.all([
    cashBalancePaise(),
    prisma.transaction.findMany({ where: { channel: 'CASH' }, orderBy: { occurredAt: 'desc' }, take: 100 }),
    prisma.transaction.aggregate({ _sum: { amountPaise: true }, where: { channel: 'CASH', direction: 'DEBIT', cashKind: 'EXPENSE', occurredAt: { gte: start, lt: end } } }),
    prisma.transaction.aggregate({ _sum: { amountPaise: true }, where: { channel: 'CASH', cashKind: 'ATM_WITHDRAWAL', occurredAt: { gte: start, lt: end } } }),
    prisma.transaction.findMany({ where: { channel: 'CASH', cashKind: 'ADJUSTMENT', occurredAt: { gte: start, lt: end } }, select: { direction: true, amountPaise: true } }),
  ]);
  const unaccounted = variance.reduce((s, v) => s + (v.direction === 'CREDIT' ? v.amountPaise : -v.amountPaise), 0);

  return (
    <div className="space-y-5">
      <h1 className="px-1 text-2xl font-semibold tracking-tight">Cash wallet</h1>
      <section className="glass space-y-5 p-5" aria-label="Cash balance">
        <div>
          <p className="muted text-sm">Cash in hand</p>
          <p className={`amount text-[2.6rem] leading-tight font-semibold ${balance < 0 ? 'debit' : ''}`}>{formatINR(balance)}</p>
          {balance < 0 && <p className="debit mt-1 text-sm">Your ledger is below zero. Use Adjust to match the cash you’re actually holding.</p>}
        </div>
        <CashActions />
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div className="glass-inset p-2.5"><dt className="muted text-[0.7rem]">Spent (month)</dt><dd className="amount text-sm font-semibold">{formatINR0(spent._sum.amountPaise ?? 0)}</dd></div>
          <div className="glass-inset p-2.5"><dt className="muted text-[0.7rem]">From ATMs</dt><dd className="amount text-sm font-semibold">{formatINR0(atm._sum.amountPaise ?? 0)}</dd></div>
          <div className="glass-inset p-2.5"><dt className="muted text-[0.7rem]">Unaccounted</dt><dd className={`amount text-sm font-semibold ${unaccounted < 0 ? 'debit' : ''}`}>{unaccounted === 0 ? '₹0' : `${unaccounted < 0 ? '−' : '+'}${formatINR0(Math.abs(unaccounted))}`}</dd></div>
        </dl>
      </section>
      <section aria-label="Cash ledger">
        <h2 className="mb-2 px-2 font-semibold">Ledger</h2>
        <TransactionList txs={rows.map(toView)} emptyHint="No cash entries yet. Tap Spent to log your first one." />
      </section>
    </div>
  );
}
