import { NextRequest, NextResponse } from 'next/server';
import { importFromForm } from '@/lib/pasteImport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ status: 'FAILED', detail: 'Expected form data' }, { status: 400 });
  const r = await importFromForm(form);
  return NextResponse.json(r, { status: r.status === 'FAILED' ? 422 : 200 });
}
