import type { Transaction } from '@prisma/client';

/** JSON-safe transaction shape shared by server pages and client components. */
export interface TxView {
  id: string;
  channel: string;
  direction: 'DEBIT' | 'CREDIT';
  amountPaise: number;
  occurredAt: string;
  timeKnown: boolean;
  counterparty: string | null;
  normalizedMerchant: string | null;
  note: string | null;
  upiRefId: string | null;
  upiApp: string | null;
  sources: string[];
  bank: string | null;
  accountLast4: string | null;
  cashKind: string | null;
  category: string | null;
  subcategory: string | null;
  tags: string[];
  confidence: number | null;
  classifiedBy: string | null;
  excludeFromTotals: boolean;
  isAtm: boolean;
  linked: boolean;
  receiptFile: string | null;
  rawText: string | null;
}

const arr = (s: string): string[] => {
  try { const v = JSON.parse(s); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
};

export function toView(t: Transaction): TxView {
  return {
    id: t.id, channel: t.channel, direction: t.direction as 'DEBIT' | 'CREDIT', amountPaise: t.amountPaise,
    occurredAt: t.occurredAt.toISOString(), timeKnown: t.timeKnown, counterparty: t.counterparty, normalizedMerchant: t.normalizedMerchant,
    note: t.note, upiRefId: t.upiRefId, upiApp: t.upiApp, sources: arr(t.sources), bank: t.bank, accountLast4: t.accountLast4,
    cashKind: t.cashKind, category: t.category, subcategory: t.subcategory, tags: arr(t.tags), confidence: t.confidence,
    classifiedBy: t.classifiedBy, excludeFromTotals: t.excludeFromTotals, isAtm: t.isAtm, linked: !!t.linkedTransactionId,
    receiptFile: t.receiptFile, rawText: t.rawText,
  };
}

export const displayName = (t: Pick<TxView, 'normalizedMerchant' | 'counterparty' | 'cashKind' | 'direction'>) =>
  t.normalizedMerchant || t.counterparty ||
  (t.cashKind === 'ATM_WITHDRAWAL' ? 'ATM withdrawal' : t.cashKind === 'ADJUSTMENT' ? 'Cash adjustment' : t.direction === 'CREDIT' ? 'Money received' : 'Payment');
