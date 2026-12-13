import Link from 'next/link';
import { ChevronRight, Download, Smartphone } from 'lucide-react';
import { getPublicAiSettings } from '@/lib/ai/service';
import { MODEL_PRESETS } from '@/lib/ai/classifier';
import { AiSettingsForm } from '@/components/AiSettingsForm';
import { LockButton } from '@/components/LockButton';

export const dynamic = 'force-dynamic';

export default async function Settings() {
  const ai = await getPublicAiSettings();
  const passcode = !!process.env.APP_PASSCODE;
  const encKey = !!process.env.ENCRYPTION_KEY;

  return (
    <div className="space-y-5">
      <h1 className="px-1 text-2xl font-semibold tracking-tight">Settings</h1>

      {!encKey && <p role="alert" className="glass px-4 py-3 text-sm debit">ENCRYPTION_KEY isn’t set, so API keys and the sync token can’t be stored. Add it to your environment (see .env.example) and restart.</p>}

      <Link href="/settings/upi-sync" className="glass press flex items-center gap-3 p-4">
        <Smartphone size={22} aria-hidden />
        <span className="flex-1"><b className="font-semibold">UPI Sync</b><span className="muted block text-sm">Webhook URL, token, test simulator and logs</span></span>
        <ChevronRight size={20} className="faint" aria-hidden />
      </Link>

      <section className="glass space-y-4 p-5" aria-labelledby="ai-h">
        <div>
          <h2 id="ai-h" className="font-semibold">AI classification</h2>
          <p className="muted text-sm">Sorts payments into categories and reads messages the parser can’t. Keys are encrypted before they’re stored and never sent back to this screen.</p>
        </div>
        <AiSettingsForm initial={ai} presets={MODEL_PRESETS} canStoreKeys={encKey} />
      </section>

      <section className="glass divide-y divide-[var(--edge-dim)] rounded-[28px]">
        <a href="/api/export" className="press flex items-center gap-3 p-4" download>
          <Download size={20} aria-hidden /><span className="flex-1"><b className="font-semibold">Export to CSV</b><span className="muted block text-sm">All transactions, opens in Excel or Sheets</span></span>
        </a>
        <div className="space-y-2 p-4">
          <p className="font-semibold">Passcode</p>
          <p className="muted text-sm">{passcode ? 'The app asks for your passcode on each new device.' : 'Not set. Anyone with the link can open this app. Set APP_PASSCODE in your environment before putting it online.'}</p>
          {passcode && <LockButton />}
        </div>
      </section>
    </div>
  );
}
