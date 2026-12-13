import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Spreadsheet apps execute cells starting with = + - @ — neutralise them.
const cell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const ist = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().replace('T', ' ').slice(0, 19);

export async function GET() {
  const rows = await prisma.transaction.findMany({ orderBy: { occurredAt: 'desc' } });
  const head = ['date_ist', 'channel', 'direction', 'amount_inr', 'merchant', 'category', 'subcategory', 'app', 'upi_ref', 'counted_in_totals', 'note'];
  const lines = rows.map((t) =>
    [ist(t.occurredAt), t.channel, t.direction, (t.amountPaise / 100).toFixed(2), t.normalizedMerchant ?? t.counterparty, t.category, t.subcategory, t.upiApp, t.upiRefId, t.excludeFromTotals ? 'no' : 'yes', t.note].map(cell).join(','),
  );
  return new NextResponse([head.join(','), ...lines].join('\n'), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="kharcha-export.csv"' },
  });
}
