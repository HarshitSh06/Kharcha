'use client';
import { useState } from 'react';
import { Lock } from 'lucide-react';

export default function Unlock() {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    const r = await fetch('/api/unlock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: code }) });
    if (r.ok) {
      const next = new URLSearchParams(location.search).get('next') || '/';
      location.href = next.startsWith('/') && !next.startsWith('//') ? next : '/';
    } else {
      setErr((await r.json().catch(() => ({}))).error ?? 'Could not unlock');
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-[70dvh] place-items-center">
      <form onSubmit={submit} className="glass w-full space-y-4 p-6 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full glass-inset"><Lock size={24} /></div>
        <h1 className="text-xl font-semibold">Kharcha is locked</h1>
        <input className="field text-center text-lg tracking-widest" type="password" inputMode="text" autoComplete="current-password" placeholder="Passcode" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
        {err && <p role="alert" className="text-sm debit">{err}</p>}
        <button className="btn btn-primary w-full press" disabled={busy || !code}>{busy ? 'Unlocking…' : 'Unlock'}</button>
      </form>
    </div>
  );
}
