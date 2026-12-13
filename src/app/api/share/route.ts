import { NextRequest, NextResponse } from 'next/server';
import { importFromForm } from '@/lib/pasteImport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// PWA share target (Android): share an SMS or screenshot to "Kharcha" from any app.
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const r = form ? await importFromForm(form) : { status: 'FAILED', detail: 'Nothing shared' };
  const url = new URL('/transactions', req.url);
  url.searchParams.set('imported', r.status.toLowerCase());
  return NextResponse.redirect(url, 303);
}
