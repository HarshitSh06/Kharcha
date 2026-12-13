'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Delete, X } from 'lucide-react';
import { CATEGORIES } from '@/lib/ai/categories';
import { formatINR } from '@/lib/format';
import { downscale } from '@/lib/imageResize';
import { enqueueCash } from '@/lib/offlineQueue';
import { toast, type CashSheetKind } from '@/lib/events';

const KINDS: Array<{ id: CashSheetKind; label: string }> = [
  { id: 'EXPENSE', label: 'Spent' }, { id: 'INCOME', label: 'Received' }, { id: 'ATM_WITHDRAWAL', label: 'ATM' }, { id: 'ADJUSTMENT', label: 'Adjust' },
];
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as const;

function display(d: string) {
  if (!d) return '0';
  const [i, f] = d.split('.');
  const int = Number(i || '0').toLocaleString('en-IN');
  return f === undefined ? int : `${int}.${f}`;
}
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `c${Date.now()}${Math.random().toString(36).slice(2, 10)}`);

export function QuickAddCash({ initialKind, onDone }: { initialKind: CashSheetKind; onDone: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState<CashSheetKind>(initialKind);
  const [digits, setDigits] = useState('');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [category, setCategory] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/cash').then((r) => r.json()).then((d) => setBalance(d.balancePaise)).catch(() => {});
  }, []);

  function press(k: (typeof KEYS)[number]) {
    setError('');
    setDigits((d) => {
      if (k === 'del') return d.slice(0, -1);
      if (k === '.') return d.includes('.') ? d : (d || '0') + '.';
      if (d.includes('.') && d.split('.')[1].length >= 2) return d;
      if (d === '0') return k;
      return d.replace('.', '').length >= 9 ? d : d + k;
    });
  }

  const amountNum = digits ? parseFloat(digits) : 0;
  const variance = kind === 'ADJUSTMENT' && balance != null && digits ? Math.round(amountNum * 100) - balance : null;
  const canSave = kind === 'ADJUSTMENT' ? digits !== '' && variance !== 0 : amountNum > 0;
  const needsMerchant = kind === 'EXPENSE' || kind === 'INCOME';

  async function save() {
    setBusy(true); setError('');
    const clientId = uid();
    const fields: Record<string, string> = { kind, clientId, occurredAt: new Date().toISOString() };
    if (kind === 'ADJUSTMENT') fields.actualBalance = digits; else fields.amount = digits;
    if (merchant.trim()) fields.merchant = merchant.trim();
    if (note.trim()) fields.note = note.trim();
    if (category && kind === 'EXPENSE') fields.category = category;

    try {
      if (!navigator.onLine) throw new TypeError('offline');
      const body = new FormData();
      Object.entries(fields).forEach(([k, v]) => body.append(k, v));
      if (receipt) body.append('receipt', await downscale(receipt, 1280));
      const res = await fetch('/api/cash', { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error ?? 'Could not save'); setBusy(false); return; }
      toast(kind === 'ADJUSTMENT' ? 'Cash balance adjusted' : `Saved · cash in hand ${formatINR(data.balancePaise)}`);
      router.refresh();
      onDone();
    } catch (e) {
      if (e instanceof TypeError) { // no connection: keep it on the phone and sync later
        enqueueCash({ clientId, kind, amount: fields.amount ?? '', actualBalance: fields.actualBalance, merchant: fields.merchant, note: fields.note, category: fields.category, occurredAt: fields.occurredAt });
        toast('Offline — saved on this phone, will sync automatically');
        onDone();
      } else { setError('Something went wrong. Try again.'); setBusy(false); }
    }
  }

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Cash entry type" className="glass-inset grid grid-cols-4 gap-1 p-1">
        {KINDS.map((k) => (
          <button key={k.id} role="tab" aria-selected={kind === k.id} onClick={() => { setKind(k.id); setError(''); }}
            className={`press min-h-10 rounded-2xl text-sm font-semibold ${kind === k.id ? 'lens' : 'muted'}`}>{k.label}</button>
        ))}
      </div>

      <div className="text-center">
        <p className="muted text-sm">
          {kind === 'ADJUSTMENT' ? 'Cash you are holding right now' : kind === 'ATM_WITHDRAWAL' ? 'Withdrawn from ATM' : kind === 'INCOME' ? 'Cash received' : 'Cash spent'}
        </p>
        <p className="amount mt-1 text-5xl font-semibold" aria-live="polite"><span className="faint mr-1 text-3xl">₹</span>{display(digits)}</p>
        {kind === 'ADJUSTMENT' && balance != null && (
          <p className="muted mt-2 text-sm">
            Ledger says {formatINR(balance)}
            {variance != null && variance !== 0 && <> · <span className={variance > 0 ? 'credit' : 'debit'}>{variance > 0 ? '+' : '−'}{formatINR(Math.abs(variance))} unaccounted</span></>}
            {variance === 0 && ' · already matches'}
          </p>
        )}
        {kind === 'ATM_WITHDRAWAL' && <p className="muted mt-2 text-sm">Moves money from your bank into cash — not counted as spending.</p>}
      </div>

      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Amount keypad">
        {KEYS.map((k) => (
          <button key={k} onClick={() => press(k)} aria-label={k === 'del' ? 'Delete last digit' : k}
            className="glass-inset press amount grid min-h-14 place-items-center text-2xl font-medium">
            {k === 'del' ? <Delete size={24} aria-hidden /> : k}
          </button>
        ))}
      </div>

      {needsMerchant && (
        <input className="field" placeholder={kind === 'INCOME' ? 'Received from (optional)' : 'Paid to (optional) — e.g. chai stall'} value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={80} />
      )}
      {kind === 'EXPENSE' && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Category">
          <button className="chip shrink-0" aria-pressed={category === ''} onClick={() => setCategory('')}>Auto</button>
          {CATEGORIES.map((c) => <button key={c} className="chip shrink-0" aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}
        </div>
      )}
      {kind !== 'ADJUSTMENT' && <input className="field" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />}

      {kind === 'EXPENSE' && (
        <div className="flex items-center gap-3">
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
          <button type="button" className="btn press" onClick={() => fileRef.current?.click()}><Camera size={18} aria-hidden /> {receipt ? 'Change receipt' : 'Add receipt photo'}</button>
          {receipt && <button type="button" aria-label="Remove receipt" className="glass-inset press grid size-9 place-items-center rounded-full" onClick={() => setReceipt(null)}><X size={16} /></button>}
        </div>
      )}

      {error && <p role="alert" className="text-center text-sm debit">{error}</p>}
      <button className="btn btn-primary press w-full" disabled={!canSave || busy} onClick={save}>
        {busy ? 'Saving…' : kind === 'ADJUSTMENT' ? 'Adjust cash balance' : kind === 'ATM_WITHDRAWAL' ? 'Add to cash wallet' : kind === 'INCOME' ? 'Add cash received' : 'Save expense'}
      </button>
    </div>
  );
}
