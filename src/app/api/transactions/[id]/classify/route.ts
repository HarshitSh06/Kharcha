import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { classifyAndStore, getAiConfig } from '@/lib/ai/service';
import { toView } from '@/lib/serialize';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tx = await prisma.transaction.findUnique({ where: { id } });
  if (!tx) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (!(await getAiConfig())) return NextResponse.json({ error: 'Add an AI key in Settings to classify with AI.' }, { status: 400 });
  const updated = await classifyAndStore(tx, { force: true });
  return NextResponse.json({ transaction: toView(updated), changed: updated.updatedAt.getTime() !== tx.updatedAt.getTime() });
}
