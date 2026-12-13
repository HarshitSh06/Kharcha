import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, constantTimeEqual, expectedSession } from '@/lib/session';

// The ingest webhook authenticates with its own bearer token, so it bypasses the passcode gate.
const PUBLIC = [/^\/api\/upi\/ingest$/, /^\/unlock/, /^\/api\/unlock$/, /^\/_next\//, /^\/icons\//, /^\/manifest\.json$/, /^\/sw\.js$/, /^\/favicon/, /^\/offline$/];

export async function middleware(req: NextRequest) {
  const expected = await expectedSession(); // null => passcode gate disabled
  if (!expected) return NextResponse.next();

  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();

  const got = req.cookies.get(SESSION_COOKIE)?.value;
  if (got && constantTimeEqual(got, expected)) return NextResponse.next();

  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = '/unlock';
  url.search = '';
  url.searchParams.set('next', pathname);
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
