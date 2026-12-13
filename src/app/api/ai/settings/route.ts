import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { clearApiKey, getPublicAiSettings, getSettings, saveApiKey } from '@/lib/ai/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(await getPublicAiSettings());
}

const body = z.object({
  provider: z.enum(['openai', 'gemini']).optional(),
  openaiModel: z.string().min(2).max(80).regex(/^[\w.\-:]+$/).optional(),
  geminiModel: z.string().min(2).max(80).regex(/^[\w.\-:]+$/).optional(),
  autoClassify: z.boolean().optional(),
  llmParseFallback: z.boolean().optional(),
  apiKey: z.object({ provider: z.enum(['openai', 'gemini']), value: z.string().min(10).max(300).nullable() }).optional(),
});

export async function PUT(req: NextRequest) {
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid settings' }, { status: 400 });
  const { apiKey, ...rest } = p.data;
  try {
    if (apiKey) {
      if (apiKey.value) await saveApiKey(apiKey.provider, apiKey.value);
      else await clearApiKey(apiKey.provider);
    }
    await getSettings();
    if (Object.keys(rest).length) await prisma.appSettings.update({ where: { id: 'singleton' }, data: rest });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not save' }, { status: 500 });
  }
  return NextResponse.json(await getPublicAiSettings());
}
