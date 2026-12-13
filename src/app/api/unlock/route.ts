import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, expectedSession } from '@/lib/session';
import { safeEqual } from '@/lib/crypto';
import { rateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const expected = await expectedSession();
  if (!expected) return NextResponse.json({ ok: true });
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (!rateLimit(`unlock:${ip}`, 8, 5 * 60_000)) return NextResponse.json({ error: 'Too many attempts. Try again in a few minutes.' }, { status: 429 });

  const { passcode } = (await req.json().catch(() => ({}))) as { passcode?: string };
  if (!passcode || !safeEqual(passcode, process.env.APP_PASSCODE ?? '')) return NextResponse.json({ error: 'Wrong passcode' }, { status: 401 });

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, expected, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 30 });
  return res;
}

/** Lock the app (clears the session cookie). */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
