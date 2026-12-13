import { NextRequest, NextResponse } from 'next/server';
import { readReceipt } from '@/lib/receipts';

export const runtime = 'nodejs';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const r = await readReceipt(file);
  if (!r) return new NextResponse('Not found', { status: 404 });
  return new NextResponse(new Uint8Array(r.data), { headers: { 'content-type': r.type, 'cache-control': 'private, max-age=31536000, immutable' } });
}
