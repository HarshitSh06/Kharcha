import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ingest } from '@/lib/ingest';
import { parseUpi } from '@/lib/parsers/upiParser';
import { getAiConfig } from '@/lib/ai/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const body = z.object({
  text: z.string().min(1).max(4000),
  packageName: z.string().max(200).optional(),
  sender: z.string().max(100).optional(),
  dryRun: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'invalid body' }, { status: 400 });
  const { text, packageName, sender, dryRun } = p.data;

  if (dryRun) {
    const parsed = await parseUpi(text, { packageName, sender }, { allowLlm: !!(await getAiConfig()) });
    return NextResponse.json({ dryRun: true, parsed: { ...parsed, timestamp: parsed.timestamp.toISOString() } });
  }
  const result = await ingest({ rawText: text, via: 'SIMULATOR', packageName, sender });
  return NextResponse.json({ dryRun: false, ...result });
}
