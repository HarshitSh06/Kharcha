export const IST_OFFSET_MS = 5.5 * 3600_000;

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** 12540000 paise -> "₹1,25,400.00" */
export const formatINR = (paise: number) => inr.format(paise / 100);
export const formatINR0 = (paise: number) => inr0.format(paise / 100);
export const signedINR = (paise: number, direction: string) => `${direction === 'CREDIT' ? '+' : '−'}${formatINR(paise)}`;

export function parseRupeesToPaise(v: string | number): number | null {
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  const paise = Math.round(n * 100);
  return paise > 0 && paise <= 2_000_000_000 ? paise : null;
}

/** 'YYYY-MM-DD' in IST */
export const istDayKey = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

export function istMonthRange(ref = new Date()) {
  const t = new Date(ref.getTime() + IST_OFFSET_MS);
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth();
  return {
    start: new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS),
    end: new Date(Date.UTC(y, m + 1, 1) - IST_OFFSET_MS),
    label: new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(ref),
  };
}

const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

export function dayLabel(d: Date, now = new Date()) {
  const k = istDayKey(d);
  if (k === istDayKey(now)) return 'Today';
  if (k === istDayKey(new Date(now.getTime() - 86_400_000))) return 'Yesterday';
  return dayFmt.format(d);
}
export const timeLabel = (d: Date) => timeFmt.format(d);
