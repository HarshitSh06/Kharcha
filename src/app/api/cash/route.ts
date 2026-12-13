import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { addCash, cashBalancePaise, CashError } from '@/lib/cash';
import { saveReceipt } from '@/lib/receipts';
import { isCategory } from '@/lib/ai/categories';
import { parseRupeesToPaise } from '@/lib/format';
import { toView } from '@/lib/serialize';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  kind: z.enum(['EXPENSE', 'INCOME', 'ATM_WITHDRAWAL', 'ADJUSTMENT']),
  amount: z.string().or(z.number()).optional(),
  actualBalance: z.string().or(z.number()).optional(),
  merchant: z.string().max(80).optional(),
  note: z.string().max(300).optional(),
  category: z.string().optional(),
  occurredAt: z.string().optional(),
  clientId: z.string().min(8).max(64).optional(),
});

export async function GET() {
  return NextResponse.json({ balancePaise: await cashBalancePaise() });
}

export async function POST(req: NextRequest) {
  let raw: Record<string, unknown>;
  let receipt: File | null = null;
  if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
    const f = await req.formData();
    raw = Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === 'string'));
    const r = f.get('receipt');
    if (r instanceof File && r.size > 0) receipt = r;
  } else {
    raw = await req.json().catch(() => ({}));
  }
  const p = schema.safeParse(raw);
  if (!p.success) return NextResponse.json({ error: 'Invalid cash entry' }, { status: 400 });
  const d = p.data;

  const amountPaise = d.amount != null && d.amount !== '' ? parseRupeesToPaise(d.amount) : null;
  const actual = d.actualBalance != null && d.actualBalance !== '' ? Number(String(d.actualBalance).replace(/,/g, '')) : null;
  if (d.kind !== 'ADJUSTMENT' && !amountPaise) return NextResponse.json({ error: 'Enter an amount greater than zero' }, { status: 400 });
  if (d.kind === 'ADJUSTMENT' && (actual == null || !Number.isFinite(actual) || actual < 0)) return NextResponse.json({ error: 'Enter the cash you counted' }, { status: 400 });

  try {
    const receiptFile = receipt ? await saveReceipt(receipt) : null;
    const when = d.occurredAt ? new Date(d.occurredAt) : new Date();
    const { tx, linked } = await addCash({
      kind: d.kind, amountPaise: amountPaise ?? undefined, actualBalancePaise: actual != null ? Math.round(actual * 100) : undefined,
      merchant: d.merchant, note: d.note, category: d.category && isCategory(d.category) ? d.category : null,
      occurredAt: Number.isNaN(when.getTime()) || when.getTime() > Date.now() + 60_000 ? new Date() : when, clientId: d.clientId, receiptFile,
    });
    return NextResponse.json({ transaction: toView(tx), linked: linked ? toView(linked) : null, balancePaise: await cashBalancePaise() });
  } catch (e) {
    if (e instanceof CashError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error('[cash]', e);
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not save' }, { status: 500 });
  }
}
