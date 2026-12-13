'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { dayLabel, formatINR, signedINR, timeLabel } from '@/lib/format';
import { istDayKey } from '@/lib/format';
import { displayName, type TxView } from '@/lib/serialize';
import { CategoryIcon } from './CategoryIcon';
import { Sheet } from './Sheet';
import { CATEGORIES } from '@/lib/ai/categories';
import { toast } from '@/lib/events';
import { Link2, Sparkles, Trash2 } from 'lucide-react';

const sub = (t: TxView) =>
  [t.category ?? 'Uncategorized', t.channel === 'CASH' ? 'Cash' : t.upiApp && t.upiApp !== 'Unknown' ? t.upiApp : t.channel === 'BANK' ? 'Bank' : 'UPI', t.timeKnown ? timeLabel(new Date(t.occurredAt)) : null]
    .filter(Boolean).join(' · ');

export function TransactionList({ txs, emptyHint, grouped = true }: { txs: TxView[]; emptyHint?: string; grouped?: boolean }) {
  const [open, setOpen] = useState<TxView | null>(null);
  if (!txs.length) return <p className="muted py-8 text-center text-sm">{emptyHint ?? 'Nothing here yet.'}</p>;

  const groups: Array<{ key: string; label: string; items: TxView[] }> = [];
  for (const t of txs) {
    const d = new Date(t.occurredAt);
    const key = grouped ? istDayKey(d) : 'all';
    const g = groups[groups.length - 1];
    if (g && g.key === key) g.items.push(t); else groups.push({ key, label: grouped ? dayLabel(d) : '', items: [t] });
  }

  return (
    <>
      <div className="space-y-5">
        {groups.map((g) => (
          <section key={g.key} aria-label={g.label || 'Transactions'}>
            {g.label && <h3 className="muted mb-2 px-2 text-sm font-semibold">{g.label}</h3>}
            <ul className="glass divide-y divide-[var(--edge-dim)] rounded-[24px]">
              {g.items.map((t) => (
                <li key={t.id}>
                  <button onClick={() => setOpen(t)} className="press flex w-full items-center gap-3 px-4 py-3 text-left">
                    <CategoryIcon category={t.category} cash={t.channel === 'CASH'} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate font-medium">{displayName(t)}{t.linked && <Link2 size={13} className="faint shrink-0" aria-label="Linked" />}</span>
                      <span className="muted block truncate text-xs">{sub(t)}</span>
                    </span>
                    <span className={`amount shrink-0 font-semibold ${t.excludeFromTotals ? 'muted' : t.direction === 'CREDIT' ? 'credit' : ''}`}>{signedINR(t.amountPaise, t.direction)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {open && <TransactionSheet tx={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function TransactionSheet({ tx, onClose }: { tx: TxView; onClose: () => void }) {
  const router = useRouter();
  const [category, setCategory] = useState(tx.category ?? '');
  const [subcategory, setSubcategory] = useState(tx.subcategory ?? '');
  const [merchant, setMerchant] = useState(tx.normalizedMerchant ?? tx.counterparty ?? '');
  const [note, setNote] = useState(tx.note ?? '');
  const [exclude, setExclude] = useState(tx.excludeFromTotals);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function call(url: string, init: RequestInit, ok: string) {
    setBusy(true);
    try {
      const r = await fetch(url, init);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error ?? 'Something went wrong', 'error'); setBusy(false); return null; }
      toast(ok); router.refresh();
      return d;
    } catch { toast('You’re offline', 'error'); setBusy(false); return null; }
  }

  async function save() {
    const body: Record<string, unknown> = { note: note.trim() || null, excludeFromTotals: exclude };
    if (category) body.category = category;
    if (subcategory !== (tx.subcategory ?? '')) body.subcategory = subcategory.trim() || null;
    if (merchant !== (tx.normalizedMerchant ?? tx.counterparty ?? '')) body.normalizedMerchant = merchant.trim() || null;
    if (category && category !== tx.category) body.rememberRule = remember;
    if (await call(`/api/transactions/${tx.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 'Saved')) onClose();
  }
  async function reclassify() {
    const d = await call(`/api/transactions/${tx.id}/classify`, { method: 'POST' }, 'Re-classified');
    if (d) onClose();
  }
  async function remove() {
    if (await call(`/api/transactions/${tx.id}`, { method: 'DELETE' }, 'Deleted')) onClose();
  }

  return (
    <Sheet title={displayName(tx)} onClose={onClose}>
      <div className="space-y-4">
        <div className="text-center">
          <p className={`amount text-4xl font-semibold ${tx.direction === 'CREDIT' ? 'credit' : ''}`}>{signedINR(tx.amountPaise, tx.direction)}</p>
          <p className="muted mt-1 text-sm">{new Date(tx.occurredAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: tx.timeKnown ? 'short' : undefined })}</p>
        </div>

        <label className="block"><span className="muted mb-1 block text-sm">Merchant</span>
          <input className="field" value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={80} /></label>

        <div>
          <span className="muted mb-1 block text-sm">Category{tx.classifiedBy ? <span className="faint"> · set by {tx.classifiedBy === 'AI' ? 'AI' : tx.classifiedBy === 'USER' ? 'you' : tx.classifiedBy === 'USER_RULE' ? 'your rule' : 'rule'}{tx.confidence != null && tx.classifiedBy === 'AI' ? ` (${Math.round(tx.confidence * 100)}%)` : ''}</span> : null}</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
            {CATEGORIES.map((c) => <button key={c} className="chip" aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}
          </div>
        </div>
        <input className="field" placeholder="Subcategory (e.g. Delivery)" value={subcategory} onChange={(e) => setSubcategory(e.target.value)} maxLength={60} />
        <input className="field" placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />

        {category && category !== tx.category && (
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-5 accent-[var(--accent)]" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Always use this category for {merchant || 'this merchant'}</label>
        )}
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-5 accent-[var(--accent)]" checked={exclude} onChange={(e) => setExclude(e.target.checked)} /> Don’t count in spending or income totals</label>

        <details className="glass-inset p-3 text-sm">
          <summary className="muted cursor-pointer font-medium">Details</summary>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="faint">Channel</dt><dd>{tx.channel === 'CASH' ? 'Cash wallet' : tx.channel}</dd>
            {tx.sources.length > 0 && <><dt className="faint">Reported by</dt><dd>{tx.sources.join(', ')}</dd></>}
            {tx.upiRefId && <><dt className="faint">UPI ref</dt><dd className="break-all">{tx.upiRefId}</dd></>}
            {tx.bank && <><dt className="faint">Bank</dt><dd>{tx.bank}{tx.accountLast4 ? ` ••${tx.accountLast4}` : ''}</dd></>}
            {tx.tags.length > 0 && <><dt className="faint">Tags</dt><dd>{tx.tags.join(', ')}</dd></>}
          </dl>
          {tx.rawText && <p className="faint mt-2 break-words text-xs">{tx.rawText}</p>}
          {tx.receiptFile && <a className="mt-2 block underline" href={`/api/receipts/${tx.receiptFile}`} target="_blank" rel="noreferrer">View receipt</a>}
        </details>

        <div className="flex gap-2">
          <button className="btn btn-primary press flex-1" onClick={save} disabled={busy}>Save</button>
          {tx.channel !== 'CASH' || tx.cashKind === 'EXPENSE' ? <button className="btn press" onClick={reclassify} disabled={busy} aria-label="Re-classify with AI"><Sparkles size={18} aria-hidden /> AI</button> : null}
        </div>
        {confirmDelete
          ? <button className="btn btn-danger press w-full" onClick={remove} disabled={busy}><Trash2 size={18} aria-hidden /> Tap again to delete {formatINR(tx.amountPaise)}</button>
          : <button className="btn press w-full" onClick={() => setConfirmDelete(true)} disabled={busy}><Trash2 size={18} aria-hidden /> Delete</button>}
      </div>
    </Sheet>
  );
}
