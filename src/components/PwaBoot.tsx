'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { flushCashQueue, queuedCount } from '@/lib/offlineQueue';
import { toast } from '@/lib/events';

export function PwaBoot() {
  const router = useRouter();
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
    const sync = async () => {
      if (!queuedCount()) return;
      const n = await flushCashQueue();
      if (n) { toast(`Synced ${n} offline cash ${n === 1 ? 'entry' : 'entries'}`); router.refresh(); }
    };
    sync();
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [router]);
  return null;
}
