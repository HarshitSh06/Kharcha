import { describe, expect, it } from 'vitest';
import { bestMatch, isSamePayment, type DedupeCandidate, type DedupeIncoming } from './dedupe';

const t0 = new Date('2026-12-10T09:00:00Z');
const existing = (o: Partial<DedupeCandidate> = {}): DedupeCandidate => ({
  amountPaise: 50000, direction: 'DEBIT', occurredAt: t0, timeKnown: true, upiRefId: null, sources: ['GPay'], ...o,
});
const incoming = (o: Partial<DedupeIncoming> = {}): DedupeIncoming => ({
  amountPaise: 50000, direction: 'DEBIT', timestamp: new Date(t0.getTime() + 60_000), timeKnown: true, upiRefId: null, upiApp: 'Bank SMS', ...o,
});

describe('isSamePayment', () => {
  it('merges GPay notification + bank SMS for the same amount within the window', () => {
    expect(isSamePayment(existing(), incoming())).toBe(true);
  });
  it('merges on identical UTR even when timestamps differ', () => {
    const a = existing({ upiRefId: '634512345678', occurredAt: new Date('2026-12-09T00:00:00Z') });
    expect(isSamePayment(a, incoming({ upiRefId: '634512345678' }))).toBe(true);
  });
  it('keeps payments with different UTRs apart', () => {
    expect(isSamePayment(existing({ upiRefId: '634512345678' }), incoming({ upiRefId: '634512345679' }))).toBe(false);
  });
  it('does not merge debit with credit (same UTR self-transfer)', () => {
    expect(isSamePayment(existing({ upiRefId: '634512345678' }), incoming({ upiRefId: '634512345678', direction: 'CREDIT' }))).toBe(false);
  });
  it('does not merge outside the window', () => {
    expect(isSamePayment(existing(), incoming({ timestamp: new Date(t0.getTime() + 11 * 60_000) }))).toBe(false);
  });
  it('treats the same app twice without a UTR as two payments', () => {
    expect(isSamePayment(existing(), incoming({ upiApp: 'GPay' }))).toBe(false);
  });
  it('widens the window to the whole day when only a date is known', () => {
    const sms = incoming({ timeKnown: false, timestamp: new Date('2026-12-10T06:30:00Z') });
    expect(isSamePayment(existing({ occurredAt: new Date('2026-12-10T12:00:00Z') }), sms)).toBe(true);
  });
  it('requires equal amounts when no UTR is available', () => {
    expect(isSamePayment(existing(), incoming({ amountPaise: 50100 }))).toBe(false);
  });
});

describe('bestMatch', () => {
  it('returns the closest duplicate', () => {
    const near = existing({ occurredAt: new Date(t0.getTime() + 30_000) });
    const far = existing({ occurredAt: new Date(t0.getTime() - 300_000) });
    expect(bestMatch([far, near], incoming())).toBe(near);
  });
});
