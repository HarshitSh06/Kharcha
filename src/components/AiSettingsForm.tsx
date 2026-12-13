'use client';
import { useState } from 'react';
import { Check, Loader2, Trash2 } from 'lucide-react';
import { toast } from '@/lib/events';

type Provider = 'openai' | 'gemini';
interface KeyInfo { hint: string; source: 'saved' | 'env' }
interface Initial {
  provider: Provider; openaiModel: string; geminiModel: string; openaiKey: KeyInfo | null; geminiKey: KeyInfo | null; autoClassify: boolean; llmParseFallback: boolean;
}
const NAMES: Record<Provider, string> = { openai: 'OpenAI (ChatGPT)', gemini: 'Google Gemini' };

export function AiSettingsForm({ initial, presets, canStoreKeys }: { initial: Initial; presets: Record<Provider, string[]>; canStoreKeys: boolean }) {
  const [s, setS] = useState(initial);
  const [keyInput, setKeyInput] = useState('');
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);

  const p = s.provider;
  const model = p === 'openai' ? s.openaiModel : s.geminiModel;
  const keyInfo = p === 'openai' ? s.openaiKey : s.geminiKey;
  const custom = !presets[p].includes(model);

  async function put(body: object, okMsg?: string) {
    const r = await fetch('/api/ai/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) { toast(d.error ?? 'Could not save', 'error'); return false; }
    setS(d); if (okMsg) toast(okMsg);
    return true;
  }

  const setModel = (m: string) => setS((x) => ({ ...x, [p === 'openai' ? 'openaiModel' : 'geminiModel']: m }));
  const commitModel = () => model.trim().length >= 2 && put(p === 'openai' ? { openaiModel: model.trim() } : { geminiModel: model.trim() });

  async function saveKey() {
    setBusy('save');
    if (await put({ apiKey: { provider: p, value: keyInput.trim() } }, 'Key saved')) setKeyInput('');
    setBusy(null);
  }
  async function runTest() {
    setBusy('test'); setTest(null);
    try {
      const r = await fetch('/api/ai/test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: p, model, ...(keyInput.trim() ? { apiKey: keyInput.trim() } : {}) }) });
      const d = await r.json();
      setTest(d.ok ? { ok: true, text: `Works · ${d.latencyMs} ms · classified “SWIGGY” as ${d.sample.category}` } : { ok: false, text: d.error ?? 'Test failed' });
    } catch { setTest({ ok: false, text: 'Could not reach the server' }); }
    setBusy(null);
  }

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Provider" className="glass-inset grid grid-cols-2 gap-1 p-1">
        {(['openai', 'gemini'] as const).map((id) => (
          <button key={id} role="radio" aria-checked={p === id} onClick={() => { setTest(null); put({ provider: id }); setS((x) => ({ ...x, provider: id })); }} className={`press min-h-10 rounded-2xl text-sm font-semibold ${p === id ? 'lens' : 'muted'}`}>{NAMES[id]}</button>
        ))}
      </div>

      <label className="block"><span className="muted mb-1 block text-sm">Model</span>
        <select className="field" value={custom ? '__custom' : model} onChange={(e) => { if (e.target.value === '__custom') setModel(''); else { setModel(e.target.value); put(p === 'openai' ? { openaiModel: e.target.value } : { geminiModel: e.target.value }); } }}>
          {presets[p].map((m) => <option key={m} value={m}>{m}</option>)}
          <option value="__custom">Other…</option>
        </select>
      </label>
      {custom && <input className="field" placeholder="Model name, e.g. gpt-4.1" value={model} onChange={(e) => setModel(e.target.value)} onBlur={commitModel} aria-label="Custom model name" autoCapitalize="none" autoCorrect="off" />}

      <label className="block"><span className="muted mb-1 block text-sm">{NAMES[p]} API key {keyInfo && <span className="faint">· {keyInfo.hint} ({keyInfo.source === 'env' ? 'from environment' : 'saved'})</span>}</span>
        <input className="field" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={keyInfo ? 'Paste a new key to replace it' : 'Paste your key'} value={keyInput} onChange={(e) => setKeyInput(e.target.value)} />
      </label>
      {!canStoreKeys && <p className="faint text-xs">Saving keys needs ENCRYPTION_KEY on the server. Until then, set OPENAI_API_KEY or GEMINI_API_KEY in the environment.</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary press" disabled={!keyInput.trim() || busy !== null || !canStoreKeys} onClick={saveKey}>{busy === 'save' ? <Loader2 className="animate-spin" size={18} /> : null} Save key</button>
        <button className="btn press" disabled={(!keyInput.trim() && !keyInfo) || busy !== null} onClick={runTest}>{busy === 'test' ? <Loader2 className="animate-spin" size={18} /> : <Check size={18} aria-hidden />} Test</button>
        {keyInfo?.source === 'saved' && <button className="btn btn-danger press" disabled={busy !== null} onClick={() => put({ apiKey: { provider: p, value: null } }, 'Key removed')} aria-label="Remove saved key"><Trash2 size={18} aria-hidden /></button>}
      </div>
      {test && <p role="status" className={`text-sm ${test.ok ? 'credit' : 'debit'}`}>{test.text}</p>}

      <div className="space-y-3 pt-1">
        <Toggle label="Classify new payments automatically" checked={s.autoClassify} onChange={(v) => { setS({ ...s, autoClassify: v }); put({ autoClassify: v }); }} />
        <Toggle label="Use AI when a message can’t be parsed" hint="Phone numbers and card numbers are masked before text leaves your server." checked={s.llmParseFallback} onChange={(v) => { setS({ ...s, llmParseFallback: v }); put({ llmParseFallback: v }); }} />
      </div>
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" role="switch" className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="text-sm"><span className="font-medium">{label}</span>{hint && <span className="muted block">{hint}</span>}</span>
    </label>
  );
}
