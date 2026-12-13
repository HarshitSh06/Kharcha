import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeIngest } from '@/lib/ingestAuth';
import { ingest, type IngestResult } from '@/lib/ingest';
import { rateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/upi/ingest        Authorization: Bearer <token>   (or x-api-key)
 *
 * JSON:        { "text": "...", "packageName"?: "com.phonepe.app", "title"?: "...", "sender"?: "AX-HDFCBK", "receivedAt"?: ISO | epoch-ms }
 * Batch JSON:  { "messages": [ ...up to 50 of the above... ] }   (used by the Android bridge to flush a queue)
 * text/plain:  the raw message body (Tasker / MacroDroid / iOS Shortcuts), optional ?package= & ?sender= query params
 */
const one = z.object({
  text: z.string().min(1).max(4000).optional(),
  message: z.string().min(1).max(4000).optional(),
  body: z.string().min(1).max(4000).optional(),
  packageName: z.string().max(200).optional(),
  package: z.string().max(200).optional(),
  title: z.string().max(300).optional(),
  sender: z.string().max(100).optional(),
  receivedAt: z.union([z.string(), z.number()]).optional(),
});
const batch = z.object({ messages: z.array(one).min(1).max(50) });

function toInput(m: z.infer<typeof one>) {
  const text = m.text ?? m.message ?? m.body;
  if (!text) return null;
  let receivedAt: Date | undefined;
  if (m.receivedAt != null) {
    const d = new Date(typeof m.receivedAt === 'number' ? m.receivedAt : /^\d{10,13}$/.test(m.receivedAt) ? Number(m.receivedAt) : m.receivedAt);
    if (!Number.isNaN(d.getTime())) receivedAt = d;
  }
  return { rawText: text, via: 'WEBHOOK' as const, packageName: m.packageName ?? m.package, title: m.title, sender: m.sender, receivedAt };
}

export async function POST(req: NextRequest) {
  if (!(await authorizeIngest(req))) return NextResponse.json({ error: 'invalid or missing token' }, { status: 401 });
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (!rateLimit(`ingest:${ip}`, 120, 60_000)) return NextResponse.json({ error: 'rate limited' }, { status: 429 });

  const ct = req.headers.get('content-type') ?? '';
  let items: ReturnType<typeof toInput>[] = [];
  let isBatch = false;
  try {
    if (ct.includes('application/json')) {
      const json = await req.json();
      if (json && typeof json === 'object' && 'messages' in json) {
        isBatch = true;
        items = batch.parse(json).messages.map(toInput);
      } else {
        items = [toInput(one.parse(json))];
      }
    } else if (ct.includes('application/x-www-form-urlencoded')) {
      const f = new URLSearchParams(await req.text());
      items = [toInput(one.parse(Object.fromEntries(f)))];
    } else {
      const text = (await req.text()).slice(0, 4000);
      const u = req.nextUrl.searchParams;
      items = [toInput({ text, packageName: u.get('package') ?? undefined, sender: u.get('sender') ?? undefined, title: u.get('title') ?? undefined })];
    }
  } catch (e) {
    return NextResponse.json({ error: 'bad request', detail: e instanceof z.ZodError ? e.issues.map((i) => i.message).join('; ') : 'unreadable body' }, { status: 400 });
  }

  const results: IngestResult[] = [];
  for (const it of items) {
    if (!it) { results.push({ status: 'FAILED', detail: 'missing text', logId: '' }); continue; }
    try { results.push(await ingest(it)); }
    catch (e) { console.error('[ingest]', e); results.push({ status: 'FAILED', detail: 'internal error', logId: '' }); }
  }
  if (isBatch) return NextResponse.json({ results });
  const r = results[0];
  return NextResponse.json(r, { status: r.status === 'FAILED' ? 422 : 200 });
}
