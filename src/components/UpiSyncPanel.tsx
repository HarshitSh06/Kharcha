'use client';
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Loader2, RefreshCw } from 'lucide-react';
import { formatINR } from '@/lib/format';
import { toast } from '@/lib/events';

const SAMPLES: Array<{ label: string; text: string; pkg?: string; sender?: string }> = [
  { label: 'GPay', text: 'You paid ₹180 to Blinkit', pkg: 'com.google.android.apps.nbu.paisa.user' },
  { label: 'PhonePe', text: 'Sent ₹75 to Metro Tea Stall', pkg: 'com.phonepe.app' },
  { label: 'Paytm', text: 'Paid ₹349 to Netflix Successfully', pkg: 'net.one97.paytm' },
  { label: 'HDFC', text: 'Sent Rs.500.00 From HDFC Bank A/C *1234 To SWIGGY On 10/12/26 Ref 634512345678 Not You? Call 18002586161', sender: 'AX-HDFCBK' },
  { label: 'SBI', text: 'Dear UPI user A/C X1234 debited by 250.0 on date 10Dec26 trf to ZOMATO Refno 634512345680. If not u? call 1800111109', sender: 'VM-SBIUPI' },
  { label: 'Credit', text: 'Credit Alert! Rs.1500.00 credited to HDFC Bank A/c XX1234 on 10-12-26 from VPA rahul@okaxis (UPI Ref No 634512345679)', sender: 'AX-HDFCBK' },
  { label: 'ATM', text: 'Rs 2000.00 withdrawn from ATM on 10-12-26 using card ending 5678 A/c XX1234. Avl Bal Rs 45,000.00', sender: 'AX-HDFCBK' },
];

interface Log { id: string; at: string; via: string; status: string; method: string | null; confidence: number | null; text: string; detail: string | null }
interface Parsed { amountPaise: number | null; direction: string | null; merchantOrCounterparty?: string | null; counterparty?: string | null; upiRefId: string | null; upiApp: string; confidence: number; method: string; notes?: string[]; isTransaction?: boolean; isAtmWithdrawal?: boolean }

function useCopy() {
  const [done, setDone] = useState('');
  return [done, async (key: string, text: string) => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    setDone(key); setTimeout(() => setDone(''), 1600);
  }] as const;
}

export function UpiSyncPanel({ publicUrl }: { publicUrl: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [tokenErr, setTokenErr] = useState('');
  const [show, setShow] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [origin, setOrigin] = useState(publicUrl);
  const [copied, copy] = useCopy();

  const [text, setText] = useState(SAMPLES[0].text);
  const [pkg, setPkg] = useState(SAMPLES[0].pkg ?? '');
  const [sender, setSender] = useState('');
  const [dry, setDry] = useState(true);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ parsed?: Parsed; status?: string; detail?: string } | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);

  const webhook = `${(publicUrl || origin).replace(/\/$/, '')}/api/upi/ingest`;
  const loadLogs = useCallback(() => fetch('/api/upi/logs').then((r) => r.json()).then((d) => setLogs(d.logs ?? [])).catch(() => {}), []);

  useEffect(() => {
    setOrigin(location.origin);
    fetch('/api/upi/token').then(async (r) => { const d = await r.json(); if (r.ok) setToken(d.token); else setTokenErr(d.error ?? 'Could not load token'); }).catch(() => setTokenErr('Could not load token'));
    loadLogs();
  }, [loadLogs]);

  async function rotate() {
    const r = await fetch('/api/upi/token', { method: 'POST' });
    const d = await r.json();
    if (r.ok) { setToken(d.token); setShow(true); toast('New token created — update your phone automation'); } else toast(d.error ?? 'Failed', 'error');
    setConfirmRotate(false);
  }

  async function run() {
    setBusy(true); setOut(null);
    try {
      const r = await fetch('/api/upi/simulate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, packageName: pkg || undefined, sender: sender || undefined, dryRun: dry }) });
      const d = await r.json();
      setOut(d);
      if (!dry) { loadLogs(); toast(d.status === 'CREATED' ? 'Test payment added' : `Result: ${String(d.status ?? '').toLowerCase()}`); }
    } catch { setOut({ detail: 'Request failed' }); }
    setBusy(false);
  }

  const curl = `curl -X POST '${webhook}' \\\n  -H 'Authorization: Bearer ${token ?? '<token>'}' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"text":"Paid ₹120 to Chai Point","packageName":"com.phonepe.app"}'`;
  const p = out?.parsed;

  return (
    <div className="space-y-5">
      <section className="glass space-y-4 p-5" aria-labelledby="hook-h">
        <h2 id="hook-h" className="font-semibold">Webhook</h2>
        <Field label="URL" value={webhook} copied={copied === 'url'} onCopy={() => copy('url', webhook)} />
        <div>
          <span className="muted mb-1 block text-sm">Token</span>
          {tokenErr ? <p role="alert" className="debit text-sm">{tokenErr}</p> : (
            <div className="flex items-center gap-2">
              <input readOnly className="field font-mono text-sm" type={show ? 'text' : 'password'} value={token ?? 'Loading…'} aria-label="Ingest token" />
              <button className="glass-inset press grid size-12 shrink-0 place-items-center rounded-2xl" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide token' : 'Show token'}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              <button className="glass-inset press grid size-12 shrink-0 place-items-center rounded-2xl" disabled={!token} onClick={() => token && copy('tok', token)} aria-label="Copy token">{copied === 'tok' ? <Check size={18} /> : <Copy size={18} />}</button>
            </div>
          )}
          <div className="mt-2">
            {confirmRotate
              ? <button className="btn btn-danger press min-h-9 text-sm" onClick={rotate}>Tap to confirm — the old token stops working</button>
              : <button className="btn press min-h-9 text-sm" onClick={() => setConfirmRotate(true)}><RefreshCw size={15} aria-hidden /> Generate a new token</button>}
          </div>
        </div>

        <details className="glass-inset p-3 text-sm">
          <summary className="muted cursor-pointer font-medium">How to connect your phone</summary>
          <div className="mt-3 space-y-3 leading-relaxed">
            <p><b>Android app (best):</b> build the Capacitor shell in <code>android-native/</code>, open this screen inside it and tap Link, Allow, Allow.</p>
            <p><b>Tasker / MacroDroid:</b> trigger on “SMS received” or “Notification” from your bank and UPI apps, then send an HTTP POST to the URL above with header <code>Authorization: Bearer &lt;token&gt;</code>. The body can be plain text (the message) or JSON with <code>text</code>, <code>packageName</code> and <code>sender</code>.</p>
            <p><b>iPhone:</b> iOS doesn’t let apps read messages. Create a Shortcuts automation (“When I get a message from…”) that runs <i>Get contents of URL</i> with the POST above, or share a message to Kharcha.</p>
            <pre className="overflow-x-auto rounded-xl bg-black/10 p-3 text-xs">{curl}</pre>
            <button className="btn press min-h-9 text-sm" onClick={() => copy('curl', curl)}>{copied === 'curl' ? <Check size={15} /> : <Copy size={15} />} Copy cURL</button>
          </div>
        </details>
      </section>

      <section className="glass space-y-4 p-5" aria-labelledby="sim-h">
        <h2 id="sim-h" className="font-semibold">Test simulator</h2>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Sample messages">
          {SAMPLES.map((s) => <button key={s.label} className="chip press shrink-0" onClick={() => { setText(s.text); setPkg(s.pkg ?? ''); setSender(s.sender ?? ''); setOut(null); }}>{s.label}</button>)}
        </div>
        <textarea className="field" value={text} onChange={(e) => setText(e.target.value)} aria-label="Message to test" maxLength={4000} />
        <div className="grid grid-cols-2 gap-2">
          <input className="field text-sm" placeholder="Package (optional)" value={pkg} onChange={(e) => setPkg(e.target.value)} aria-label="Android package name" autoCapitalize="none" />
          <input className="field text-sm" placeholder="SMS sender (optional)" value={sender} onChange={(e) => setSender(e.target.value)} aria-label="SMS sender" autoCapitalize="none" />
        </div>
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-5 accent-[var(--accent)]" checked={dry} onChange={(e) => setDry(e.target.checked)} /> Preview only — don’t save a transaction</label>
        <button className="btn btn-primary press w-full" onClick={run} disabled={busy || !text.trim()}>{busy ? <Loader2 className="animate-spin" size={18} /> : null} {dry ? 'Preview parse' : 'Send as a real message'}</button>

        {out && (
          <div className="glass-inset space-y-1 p-4 text-sm" role="status">
            {out.status && <p className="font-semibold">{out.status === 'CREATED' ? 'Added a transaction' : out.status === 'MERGED' ? 'Merged with an existing payment' : out.status === 'DUPLICATE' ? 'Duplicate — ignored' : out.status === 'IGNORED' ? 'Not a payment — ignored' : 'Failed'}{out.detail ? <span className="muted font-normal"> · {out.detail}</span> : null}</p>}
            {p && p.isTransaction === false && !out.status && <p className="font-semibold">Not a payment message{p.notes?.length ? <span className="muted font-normal"> · {p.notes[0]}</span> : null}</p>}
            {p && (p.amountPaise != null || out.status) && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
                <dt className="faint">Amount</dt><dd>{p.amountPaise != null ? `${p.direction === 'CREDIT' ? '+' : '−'}${formatINR(p.amountPaise)}` : '—'}</dd>
                <dt className="faint">Counterparty</dt><dd>{p.merchantOrCounterparty ?? p.counterparty ?? '—'}</dd>
                <dt className="faint">UPI ref</dt><dd>{p.upiRefId ?? '—'}</dd>
                <dt className="faint">App</dt><dd>{p.upiApp}{p.isAtmWithdrawal ? ' · ATM withdrawal' : ''}</dd>
                <dt className="faint">Parsed by</dt><dd>{p.method === 'REGEX' ? 'Pattern match' : p.method === 'LLM' ? 'AI' : 'Pattern match + AI'} · {Math.round(p.confidence * 100)}% sure</dd>
              </dl>
            )}
          </div>
        )}
      </section>

      <section className="glass space-y-3 p-5" aria-labelledby="log-h">
        <div className="flex items-center justify-between">
          <h2 id="log-h" className="font-semibold">Recent messages</h2>
          <button className="glass-inset press grid size-9 place-items-center rounded-full" onClick={loadLogs} aria-label="Refresh logs"><RefreshCw size={16} /></button>
        </div>
        {logs.length === 0 ? <p className="muted text-sm">Nothing received yet. Run a test above, or forward a real message.</p> : (
          <ul className="divide-y divide-[var(--edge-dim)]">
            {logs.map((l) => (
              <li key={l.id} className="py-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-semibold ${l.status === 'FAILED' ? 'debit' : l.status === 'CREATED' ? 'credit' : ''}`}>{l.status.charAt(0) + l.status.slice(1).toLowerCase()}</span>
                  <span className="faint text-xs">{l.via.toLowerCase()} · {new Date(l.at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}</span>
                </div>
                <p className="muted truncate">{l.text}</p>
                {l.detail && <p className="faint text-xs">{l.detail}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Field({ label, value, copied, onCopy }: { label: string; value: string; copied: boolean; onCopy: () => void }) {
  return (
    <div>
      <span className="muted mb-1 block text-sm">{label}</span>
      <div className="flex items-center gap-2">
        <input readOnly className="field font-mono text-sm" value={value} aria-label={label} />
        <button className="glass-inset press grid size-12 shrink-0 place-items-center rounded-2xl" onClick={onCopy} aria-label={`Copy ${label}`}>{copied ? <Check size={18} /> : <Copy size={18} />}</button>
      </div>
    </div>
  );
}
