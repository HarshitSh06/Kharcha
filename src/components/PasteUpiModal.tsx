'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ImageUp } from 'lucide-react';
import { downscale } from '@/lib/imageResize';
import { formatINR } from '@/lib/format';
import { toast } from '@/lib/events';

interface Result { status: string; detail?: string; parsed?: { amountPaise: number | null; direction: string | null; counterparty: string | null } }

export function PasteUpiModal({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [shot, setShot] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function submit() {
    setBusy(true); setRes(null);
    const body = new FormData();
    if (text.trim()) body.append('text', text.trim());
    if (shot) body.append('screenshot', await downscale(shot));
    try {
      const r = await fetch('/api/upi/paste', { method: 'POST', body });
      const data: Result = await r.json();
      setRes(data);
      if (data.status === 'CREATED' || data.status === 'MERGED' || data.status === 'DUPLICATE') {
        const p = data.parsed;
        toast(data.status === 'CREATED' ? `Added ${p?.amountPaise ? formatINR(p.amountPaise) : 'payment'}${p?.counterparty ? ` · ${p.counterparty}` : ''}` : data.status === 'MERGED' ? 'Matched an existing payment' : 'Already recorded');
        router.refresh();
        onDone();
      }
    } catch { setRes({ status: 'FAILED', detail: 'You appear to be offline. Try again when you have a connection.' }); }
    setBusy(false);
  }

  const msg = res && (res.status === 'IGNORED' ? 'That doesn’t look like a completed payment (OTPs, requests and failed payments are skipped).' : res.status === 'FAILED' ? res.detail : null);
  return (
    <div className="space-y-4">
      <p className="muted text-sm">Paste the SMS or notification text from GPay, PhonePe, Paytm, BHIM or your bank. Duplicates of payments you already have are merged automatically.</p>
      <textarea className="field" placeholder="e.g. Sent Rs.500.00 From HDFC Bank A/C *1234 To SWIGGY On 10/12/26 Ref 634512345678" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} aria-label="UPI message" />
      <div className="flex items-center gap-3">
        <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => setShot(e.target.files?.[0] ?? null)} />
        <button className="btn press" onClick={() => fileRef.current?.click()}><ImageUp size={18} aria-hidden /> {shot ? 'Change screenshot' : 'Upload screenshot'}</button>
        {shot && <span className="muted min-w-0 truncate text-sm">{shot.name}</span>}
      </div>
      {shot && <p className="faint text-xs">Screenshots are read by your AI provider (set in Settings), then parsed like any other message.</p>}
      {msg && <p role="alert" className={`text-sm ${res?.status === 'FAILED' ? 'debit' : 'muted'}`}>{msg}</p>}
      <button className="btn btn-primary press w-full" disabled={busy || (!text.trim() && !shot)} onClick={submit}>{busy ? 'Reading…' : 'Add payment'}</button>
    </div>
  );
}
