/**
 * Pure duplicate-detection rules (no DB) so they can be unit-tested.
 *
 * The same payment often arrives several times: a GPay notification, the bank's SMS and sometimes a
 * second notification when the status flips to "successful". We merge them when
 *   1. same upiRefId + direction            -> always the same payment (amount mismatch is flagged), or
 *   2. no conflicting UTR, same amount + direction, inside a time window, reported by a *different*
 *      source app than the ones already recorded.
 */

export const DEDUPE_WINDOW_MS = 10 * 60_000; // both timestamps precise
export const DATE_ONLY_WINDOW_MS = 24 * 3600_000; // one side only knows the date

export interface DedupeCandidate {
  amountPaise: number;
  direction: string;
  occurredAt: Date;
  timeKnown: boolean;
  upiRefId: string | null;
  sources: string[];
}

export interface DedupeIncoming {
  amountPaise: number;
  direction: string;
  timestamp: Date;
  timeKnown: boolean;
  upiRefId: string | null;
  upiApp: string;
}

export function isSamePayment(existing: DedupeCandidate, incoming: DedupeIncoming): boolean {
  if (existing.direction !== incoming.direction) return false;

  if (existing.upiRefId && incoming.upiRefId) return existing.upiRefId === incoming.upiRefId;
  if (existing.amountPaise !== incoming.amountPaise) return false;

  const window = existing.timeKnown && incoming.timeKnown ? DEDUPE_WINDOW_MS : DATE_ONLY_WINDOW_MS;
  if (Math.abs(existing.occurredAt.getTime() - incoming.timestamp.getTime()) > window) return false;

  // Same app reporting twice without a UTR is treated as two real payments (e.g. two ₹20 chai runs).
  return !existing.sources.includes(incoming.upiApp);
}

/** Pick the closest-in-time duplicate among DB candidates. */
export function bestMatch<T extends DedupeCandidate>(candidates: T[], incoming: DedupeIncoming): T | null {
  const hits = candidates.filter((c) => isSamePayment(c, incoming));
  if (!hits.length) return null;
  hits.sort((a, b) => Math.abs(a.occurredAt.getTime() - incoming.timestamp.getTime()) - Math.abs(b.occurredAt.getTime() - incoming.timestamp.getTime()));
  return hits[0];
}
