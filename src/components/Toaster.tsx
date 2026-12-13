'use client';
import { useEffect, useState } from 'react';

export function Toaster() {
  const [t, setT] = useState<{ message: string; tone: 'ok' | 'error'; id: number } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ message: string; tone: 'ok' | 'error' }>).detail;
      setT({ ...d, id: Date.now() });
      clearTimeout(timer);
      timer = setTimeout(() => setT(null), 3800);
    };
    window.addEventListener('kharcha:toast', on);
    return () => { window.removeEventListener('kharcha:toast', on); clearTimeout(timer); };
  }, []);
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+var(--safe-t))] z-[60] flex justify-center px-4">
      {t && (
        <div key={t.id} className={`glass glass-strong pop-in rounded-full px-5 py-3 text-sm font-medium ${t.tone === 'error' ? 'debit' : ''}`}>{t.message}</div>
      )}
    </div>
  );
}
