'use client';
import Link from 'next/link';
import { Banknote, Smartphone } from 'lucide-react';
import { openQuickCash } from '@/lib/events';

export function EmptyActions() {
  return (
    <div className="flex flex-col gap-2">
      <Link href="/settings/upi-sync" className="btn btn-primary press"><Smartphone size={18} aria-hidden /> Set up UPI sync</Link>
      <button className="btn press" onClick={() => openQuickCash('EXPENSE')}><Banknote size={18} aria-hidden /> Add a cash expense</button>
    </div>
  );
}
