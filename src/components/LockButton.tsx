'use client';
import { Lock } from 'lucide-react';

export function LockButton() {
  async function lock() {
    await fetch('/api/unlock', { method: 'DELETE' });
    // wipe cached pages so locked data isn't readable offline
    navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_CACHES' });
    location.href = '/unlock';
  }
  return <button className="btn press" onClick={lock}><Lock size={18} aria-hidden /> Lock now</button>;
}
