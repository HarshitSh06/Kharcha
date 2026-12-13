// Cash entries made without a connection are queued in localStorage and replayed (idempotently, via clientId).
const KEY = 'kharcha.cashQueue.v1';

export interface QueuedCash {
  clientId: string;
  kind: string;
  amount: string;
  merchant?: string;
  note?: string;
  category?: string;
  actualBalance?: string;
  occurredAt: string;
}

const read = (): QueuedCash[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const write = (q: QueuedCash[]) => { try { localStorage.setItem(KEY, JSON.stringify(q)); } catch { /* storage full or blocked */ } };

export const queuedCount = () => read().length;
export function enqueueCash(item: QueuedCash) { write([...read(), item]); }

/** Returns how many entries were synced. Stops at the first network failure. */
export async function flushCashQueue(): Promise<number> {
  let synced = 0;
  for (const item of read()) {
    try {
      const res = await fetch('/api/cash', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(item) });
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 429)) {
        write(read().filter((q) => q.clientId !== item.clientId)); // success, or a permanent validation error we can't fix by retrying
        if (res.ok) synced++;
      } else break;
    } catch { break; }
  }
  return synced;
}
