import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const rows = await prisma.ingestionLog.findMany({ orderBy: { receivedAt: 'desc' }, take: 25 });
  return NextResponse.json({
    logs: rows.map((r) => ({ id: r.id, at: r.receivedAt.toISOString(), via: r.via, status: r.status, method: r.parseMethod, confidence: r.confidence, text: r.rawText.slice(0, 160), detail: r.detail, transactionId: r.transactionId })),
  });
}
