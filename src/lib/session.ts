// Web-Crypto only so it runs in both the Edge middleware and Node route handlers.
export const SESSION_COOKIE = 'kh_session';

export async function expectedSession(): Promise<string | null> {
  const pass = process.env.APP_PASSCODE;
  if (!pass) return null;
  const secret = process.env.SESSION_SECRET || process.env.ENCRYPTION_KEY || 'kharcha-dev-secret';
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode('v1:' + pass));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
