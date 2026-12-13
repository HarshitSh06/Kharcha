import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { UpiSyncPanel } from '@/components/UpiSyncPanel';
import { NativeBridgeCard } from '@/components/NativeBridgeCard';

export const dynamic = 'force-dynamic';

export default function UpiSync() {
  return (
    <div className="space-y-5">
      <div className="px-1">
        <Link href="/settings" className="muted -ml-1 inline-flex items-center gap-1 text-sm"><ChevronLeft size={16} aria-hidden /> Settings</Link>
        <h1 className="text-2xl font-semibold tracking-tight">UPI Sync</h1>
        <p className="muted mt-1 text-sm">Browsers can’t read SMS or notifications, so a small helper on your phone forwards them here. Anything you paste or share is handled the same way.</p>
      </div>
      <NativeBridgeCard />
      <UpiSyncPanel publicUrl={process.env.NEXT_PUBLIC_APP_URL ?? ''} />
    </div>
  );
}
