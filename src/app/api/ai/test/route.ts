import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { AiError, testProvider, type AiConfig } from '@/lib/ai/classifier';
import { getAiConfig, getSettings } from '@/lib/ai/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const body = z.object({
  provider: z.enum(['openai', 'gemini']).optional(),
  model: z.string().max(80).optional(),
  apiKey: z.string().min(10).max(300).optional(), // test a key before saving it
});

export async function POST(req: NextRequest) {
  const p = body.safeParse(await req.json().catch(() => ({})));
  if (!p.success) return NextResponse.json({ ok: false, error: 'Invalid request' }, { status: 400 });

  const saved = await getAiConfig();
  const s = await getSettings();
  const provider = p.data.provider ?? saved?.provider ?? 'openai';
  const model = p.data.model ?? (provider === 'openai' ? s.openaiModel : s.geminiModel);
  const apiKey = p.data.apiKey ?? (saved && saved.provider === provider ? saved.apiKey : undefined);
  if (!apiKey) return NextResponse.json({ ok: false, error: 'No API key saved for this provider yet.' }, { status: 400 });

  const cfg: AiConfig = { provider, model, apiKey };
  try {
    const r = await testProvider(cfg);
    return NextResponse.json({ ok: true, latencyMs: r.latencyMs, sample: r.sample });
  } catch (e) {
    const status = e instanceof AiError ? e.status : undefined;
    const msg = e instanceof Error ? e.message.split(apiKey).join('•••') : 'Test failed';
    return NextResponse.json({ ok: false, error: status === 401 || status === 403 ? 'The provider rejected this key.' : msg }, { status: 200 });
  }
}
