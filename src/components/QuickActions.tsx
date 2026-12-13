'use client';
import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Banknote, ClipboardPaste, Plus } from 'lucide-react';
import { Sheet } from './Sheet';
import { QuickAddCash } from './QuickAddCash';
import { PasteUpiModal } from './PasteUpiModal';
import type { CashSheetKind } from '@/lib/events';

export function QuickActions() {
  const path = usePathname();
  const [fan, setFan] = useState(false);
  const [cash, setCash] = useState<CashSheetKind | null>(null);
  const [paste, setPaste] = useState(false);
  const closeCash = useCallback(() => setCash(null), []);
  const closePaste = useCallback(() => setPaste(false), []);

  useEffect(() => {
    const onCash = (e: Event) => { setFan(false); setCash((e as CustomEvent<{ kind: CashSheetKind }>).detail?.kind ?? 'EXPENSE'); };
    const onPaste = () => { setFan(false); setPaste(true); };
    window.addEventListener('kharcha:cash', onCash);
    window.addEventListener('kharcha:paste', onPaste);
    // PWA shortcuts: /?quick=cash | /?quick=paste
    const q = new URLSearchParams(location.search).get('quick');
    if (q === 'cash') setCash('EXPENSE');
    if (q === 'paste') setPaste(true);
    if (q) history.replaceState(null, '', location.pathname);
    return () => { window.removeEventListener('kharcha:cash', onCash); window.removeEventListener('kharcha:paste', onPaste); };
  }, []);

  if (path.startsWith('/unlock') || path.startsWith('/offline')) return null;
  return (
    <>
      <div className="fixed right-5 bottom-[calc(5.6rem+var(--safe-b))] z-40 flex flex-col items-end gap-3">
        {fan && (
          <>
            <button onClick={() => { setFan(false); setPaste(true); }} className="glass glass-strong pop-in press flex items-center gap-2 rounded-full py-2.5 pr-5 pl-3 text-sm font-semibold">
              <ClipboardPaste size={18} aria-hidden /> Paste UPI message
            </button>
            <button onClick={() => { setFan(false); setCash('EXPENSE'); }} className="glass glass-strong pop-in press flex items-center gap-2 rounded-full py-2.5 pr-5 pl-3 text-sm font-semibold">
              <Banknote size={18} aria-hidden /> Add cash
            </button>
          </>
        )}
        <button onClick={() => setFan((f) => !f)} aria-expanded={fan} aria-label={fan ? 'Close quick actions' : 'Quick add'}
          className="btn-primary press grid size-14 place-items-center rounded-full">
          <Plus size={26} strokeWidth={2.4} className={`transition-transform duration-300 ${fan ? 'rotate-45' : ''}`} aria-hidden />
        </button>
      </div>
      {cash && <Sheet title="Quick add cash" onClose={closeCash}><QuickAddCash initialKind={cash} onDone={closeCash} /></Sheet>}
      {paste && <Sheet title="Add a UPI payment" onClose={closePaste}><PasteUpiModal onDone={closePaste} /></Sheet>}
    </>
  );
}
