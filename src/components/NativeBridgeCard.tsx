'use client';
import { useCallback, useEffect, useState } from 'react';
import { Bell, MessageSquare, Link2 } from 'lucide-react';
import { UpiCapture, isAndroidShell } from '@/lib/native/upiCapture';
import { toast } from '@/lib/events';

type Status = { configured: boolean; notificationAccess: boolean; smsPermission: boolean };

/** Only renders inside the Capacitor Android shell. */
export function NativeBridgeCard() {
  const [android, setAndroid] = useState(false);
  const [st, setSt] = useState<Status | null>(null);
  const refresh = useCallback(() => UpiCapture.getStatus().then(setSt).catch(() => {}), []);

  useEffect(() => {
    if (!isAndroidShell()) return;
    setAndroid(true);
    refresh();
    const onVis = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refresh]);

  if (!android) return null;

  async function link() {
    try {
      const { token } = await (await fetch('/api/upi/token')).json();
      await UpiCapture.configure({ webhookUrl: `${location.origin}/api/upi/ingest`, token });
      toast('This phone is linked'); refresh();
    } catch { toast('Could not link this phone', 'error'); }
  }
  const Row = ({ ok, label, action, onClick, Icon }: { ok: boolean; label: string; action: string; onClick: () => void; Icon: typeof Bell }) => (
    <li className="flex items-center gap-3">
      <Icon size={20} aria-hidden />
      <span className="flex-1 text-sm"><span className="font-medium">{label}</span><span className={`block text-xs ${ok ? 'credit' : 'muted'}`}>{ok ? 'On' : 'Off'}</span></span>
      {!ok && <button className="btn press min-h-9 px-4 text-sm" onClick={onClick}>{action}</button>}
    </li>
  );

  return (
    <section className="glass space-y-4 p-5" aria-label="This phone">
      <h2 className="font-semibold">Capture on this phone</h2>
      <ul className="space-y-3">
        <Row ok={!!st?.configured} label="Linked to this server" action="Link" onClick={link} Icon={Link2} />
        <Row ok={!!st?.notificationAccess} label="Read UPI app notifications" action="Allow" onClick={() => UpiCapture.openNotificationSettings()} Icon={Bell} />
        <Row ok={!!st?.smsPermission} label="Read bank SMS" action="Allow" onClick={() => UpiCapture.requestSmsPermission().then(refresh)} Icon={MessageSquare} />
      </ul>
      <p className="faint text-xs">Only messages that mention an amount are forwarded. OTPs and personal chats stay on your phone.</p>
    </section>
  );
}
