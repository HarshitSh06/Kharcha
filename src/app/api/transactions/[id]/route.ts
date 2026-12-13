import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { CATEGORIES } from '@/lib/ai/categories';
import { rememberMerchantRule } from '@/lib/ai/service';
import { toView } from '@/lib/serialize';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patch = z.object({
  category: z.enum(CATEGORIES).optional(),
  subcategory: z.string().max(60).nullable().optional(),
  normalizedMerchant: z.string().max(80).nullable().optional(),
  note: z.string().max(300).nullable().optional(),
  excludeFromTotals: z.boolean().optional(),
  rememberRule: z.boolean().optional(),
});

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const p = patch.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'invalid body' }, { status: 400 });
  const { rememberRule, ...d } = p.data;

  const before = await prisma.transaction.findUnique({ where: { id } });
  if (!before) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const edited = d.category !== undefined || d.subcategory !== undefined || d.normalizedMerchant !== undefined;
  const tx = await prisma.transaction.update({
    where: { id },
    data: { ...d, ...(edited ? { classifiedBy: 'USER', confidence: 1 } : {}) },
  });
  if (rememberRule && tx.category) {
    await rememberMerchantRule(before.counterparty ?? tx.normalizedMerchant, tx.category, tx.subcategory, tx.normalizedMerchant);
  }
  return NextResponse.json({ transaction: toView(tx) });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const tx = await prisma.transaction.findUnique({ where: { id } });
  if (!tx) return NextResponse.json({ ok: true });
  // unlink the other leg of an ATM pair instead of leaving a dangling reference
  if (tx.linkedTransactionId) await prisma.transaction.updateMany({ where: { id: tx.linkedTransactionId }, data: { linkedTransactionId: null } });
  await prisma.transaction.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
