// Tiny in-memory fixed-window limiter. Good enough for one self-hosted instance; swap for Redis if you scale out.
const hits = new Map<string, { n: number; reset: number }>();

export function rateLimit(key: string, max = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return true;
  }
  h.n += 1;
  return h.n <= max;
}
