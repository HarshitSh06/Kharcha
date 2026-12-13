import Link from 'next/link';
import { prisma } from '@/lib/db';
import { toView } from '@/lib/serialize';
import { TransactionList } from '@/components/TransactionList';
import type { Prisma } from '@prisma/client';

export const dynamic = 'force-dynamic';

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
// SQLite's LIKE is already case-insensitive and rejects `mode`; Postgres needs it.
const ci = process.env.DATABASE_URL?.startsWith('file:') ? {} : { mode: 'insensitive' as const };

export default async function Transactions({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 60);
  const ch = one(sp.ch);
  const dir = one(sp.dir);
  const cat = one(sp.cat);

  const where: Prisma.TransactionWhereInput = {};
  if (['UPI', 'BANK', 'CASH'].includes(ch)) where.channel = ch;
  if (dir === 'DEBIT' || dir === 'CREDIT') where.direction = dir;
  if (cat === 'none') where.category = null;
  if (q) where.OR = [{ counterparty: { contains: q, ...ci } }, { normalizedMerchant: { contains: q, ...ci } }, { note: { contains: q, ...ci } }, { category: { contains: q, ...ci } }];

  const rows = await prisma.transaction.findMany({ where, orderBy: { occurredAt: 'desc' }, take: 150 });
  const imported = one(sp.imported);

  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams();
    const cur = { q, ch, dir, cat, ...patch };
    Object.entries(cur).forEach(([k, v]) => v && p.set(k, v));
    const s = p.toString();
    return s ? `/transactions?${s}` : '/transactions';
  };
  const Chip = ({ on, to, children }: { on: boolean; to: string; children: React.ReactNode }) => <Link href={to} className={`chip press shrink-0 ${on ? 'on' : ''}`} aria-pressed={on}>{children}</Link>;

  return (
    <div className="space-y-4">
      <h1 className="px-1 text-2xl font-semibold tracking-tight">Activity</h1>
      {imported && (
        <p role="status" className="glass px-4 py-3 text-sm">
          {imported === 'created' ? 'Payment added from what you shared.' : imported === 'merged' ? 'Matched a payment you already had.' : imported === 'duplicate' ? 'That payment was already recorded.' : imported === 'ignored' ? 'That didn’t look like a completed payment.' : 'Couldn’t import what you shared.'}
        </p>
      )}
      <form action="/transactions" className="flex gap-2">
        {ch && <input type="hidden" name="ch" value={ch} />}{dir && <input type="hidden" name="dir" value={dir} />}{cat && <input type="hidden" name="cat" value={cat} />}
        <input className="field" type="search" name="q" defaultValue={q} placeholder="Search merchant, note or category" aria-label="Search transactions" />
      </form>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip on={!ch} to={href({ ch: '' })}>All</Chip>
        <Chip on={ch === 'UPI'} to={href({ ch: 'UPI' })}>UPI</Chip>
        <Chip on={ch === 'BANK'} to={href({ ch: 'BANK' })}>Bank</Chip>
        <Chip on={ch === 'CASH'} to={href({ ch: 'CASH' })}>Cash</Chip>
        <Chip on={dir === 'DEBIT'} to={href({ dir: dir === 'DEBIT' ? '' : 'DEBIT' })}>Spent</Chip>
        <Chip on={dir === 'CREDIT'} to={href({ dir: dir === 'CREDIT' ? '' : 'CREDIT' })}>Received</Chip>
        <Chip on={cat === 'none'} to={href({ cat: cat === 'none' ? '' : 'none' })}>Uncategorized</Chip>
      </div>
      <TransactionList txs={rows.map(toView)} emptyHint={q || ch || dir || cat ? 'No payments match these filters.' : 'No payments yet. Use + to paste a UPI message or add cash.'} />
      {rows.length === 150 && <p className="faint text-center text-xs">Showing the latest 150. Export from Settings for everything.</p>}
    </div>
  );
}
