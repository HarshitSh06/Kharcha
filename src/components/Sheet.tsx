'use client';
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; prev?.focus?.(); };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button aria-label="Close" className="fade-in absolute inset-0 bg-black/35 backdrop-blur-[2px]" onClick={onClose} tabIndex={-1} />
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        className="glass glass-strong sheet-in relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-b-none rounded-t-[32px] px-5 pt-3 pb-[calc(1.25rem+var(--safe-b))] outline-none">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--ink-3)]" aria-hidden />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="glass-inset press grid size-9 place-items-center rounded-full"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
