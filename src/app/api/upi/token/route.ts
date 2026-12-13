import { NextResponse } from 'next/server';
import { getIngestToken, rotateIngestToken } from '@/lib/ai/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try { return NextResponse.json({ token: await getIngestToken({ create: true }) }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 500 }); }
}

/** Regenerate. The previous token stops working immediately. */
export async function POST() {
  try { return NextResponse.json({ token: await rotateIngestToken() }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 500 }); }
}
