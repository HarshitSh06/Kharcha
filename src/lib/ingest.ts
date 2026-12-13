import type { Transaction } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { prisma } from './db';
import { sha256 } from './crypto';
import { parseUpi, type ParsedUpi } from './parsers/upiParser';
import { bestMatch, type DedupeCandidate } from './dedupe';
import { classifyAndStore, getAiConfig, getSettings } from './ai/service';
import { linkOrCreateAtm } from './cash';

export type IngestVia = 'WEBHOOK' | 'PASTE' | 'SCREENSHOT' | 'SIMULATOR';
export type IngestStatus = 'CREATED' | 'MERGED' | 'DUPLICATE' | 'IGNORED' | 'FAILED';

export interface IngestInput {
  rawText: string;
  via: IngestVia;
  packageName?: string;
  title?: string;
  sender?: string;
  receivedAt?: Date;
}

export interface IngestResult {
  status: IngestStatus;
  transactionId?: string;
  detail?: string;
  parsed?: { amountPaise: number | null; direction: string | null; counterparty: string | null; upiRefId: string | null; upiApp: string; confidence: number; method: string; timestamp: string };
  logId: string;
}

const WALLET_APPS = new Set(['GPay', 'PhonePe', 'Paytm', 'BHIM']);
const EXACT_REPEAT_MS = 2 * 60_000;

const isVpa = (s?: string | null) => !!s && s.includes('@');

async function log(via: IngestVia, status: IngestStatus, raw: string, hash: string, extra: { parsed?: ParsedUpi; transactionId?: string; detail?: string } = {}) {
  const row = await prisma.ingestionLog.create({
    data: {
      via, status, rawText: raw.slice(0, 2000), rawHash: hash, transactionId: extra.transactionId ?? null, detail: extra.detail?.slice(0, 500) ?? null,
      parseMethod: extra.parsed?.method ?? null, confidence: extra.parsed?.confidence ?? null,
    },
  });
  return row.id;
}

const summarize = (p: ParsedUpi): IngestResult['parsed'] => ({
  amountPaise: p.amountPaise, direction: p.direction, counterparty: p.merchantOrCounterparty, upiRefId: p.upiRefId, upiApp: p.upiApp,
  confidence: p.confidence, method: p.method, timestamp: p.timestamp.toISOString(),
});

export async function ingest(input: IngestInput): Promise<IngestResult> {
  const raw = input.rawText.trim().slice(0, 4000);
  const hash = sha256(`${input.packageName ?? ''}|${raw.toLowerCase().replace(/\s+/g, ' ')}`);
  if (!raw) return { status: 'FAILED', detail: 'Empty message', logId: await log(input.via, 'FAILED', raw, hash, { detail: 'Empty message' }) };

  // Same bytes re-delivered seconds apart (flaky forwarder, notification re-post) -> drop silently.
  const repeat = await prisma.ingestionLog.findFirst({
    where: { rawHash: hash, status: { in: ['CREATED', 'MERGED', 'DUPLICATE'] }, receivedAt: { gte: new Date(Date.now() - EXACT_REPEAT_MS) } },
    orderBy: { receivedAt: 'desc' },
  });
  if (repeat) {
    return { status: 'DUPLICATE', transactionId: repeat.transactionId ?? undefined, detail: 'Identical message received moments ago', logId: await log(input.via, 'DUPLICATE', raw, hash, { transactionId: repeat.transactionId ?? undefined, detail: 'identical repeat' }) };
  }

  const settings = await getSettings();
  const allowLlm = settings.llmParseFallback && !!(await getAiConfig());
  const parsed = await parseUpi(raw, { receivedAt: input.receivedAt, packageName: input.packageName, title: input.title, sender: input.sender }, { allowLlm });

  if (!parsed.isTransaction) {
    return { status: 'IGNORED', detail: parsed.notes.join('; ') || 'Not a payment message', parsed: summarize(parsed), logId: await log(input.via, 'IGNORED', raw, hash, { parsed, detail: parsed.notes.join('; ') }) };
  }
  if (!parsed.amountPaise || !parsed.direction) {
    const detail = 'Could not read the amount or direction. ' + parsed.notes.join('; ');
    return { status: 'FAILED', detail, parsed: summarize(parsed), logId: await log(input.via, 'FAILED', raw, hash, { parsed, detail }) };
  }

  const { tx, merged } = await upsertTransaction(parsed, raw);
  let finalTx = tx;
  try {
    if (parsed.isAtmWithdrawal && parsed.direction === 'DEBIT') {
      const r = await linkOrCreateAtm({ amountPaise: tx.amountPaise, occurredAt: tx.occurredAt, source: 'bank', bankTx: tx });
      finalTx = r.tx;
    } else if (!tx.category) {
      finalTx = await classifyAndStore(tx);
    }
  } catch (e) {
    console.warn('[ingest] post-processing failed:', e instanceof Error ? e.message : e);
  }

  const status: IngestStatus = merged ? 'MERGED' : 'CREATED';
  return { status, transactionId: finalTx.id, parsed: summarize(parsed), logId: await log(input.via, status, raw, hash, { parsed, transactionId: finalTx.id, detail: merged ? 'merged with an existing transaction' : undefined }) };
}

async function upsertTransaction(p: ParsedUpi, raw: string): Promise<{ tx: Transaction; merged: boolean }> {
  const direction = p.direction!;
  const amountPaise = p.amountPaise!;
  const wide = 24 * 3600_000;

  // 1) candidates: same UTR, or same amount/direction near in time
  const byRef = p.upiRefId
    ? await prisma.transaction.findUnique({ where: { upiRefId_direction: { upiRefId: p.upiRefId, direction } } })
    : null;
  if (byRef) return { tx: await mergeInto(byRef, p), merged: true };

  const rows = await prisma.transaction.findMany({
    where: { channel: { in: ['UPI', 'BANK'] }, direction, amountPaise, occurredAt: { gte: new Date(p.timestamp.getTime() - wide), lte: new Date(p.timestamp.getTime() + wide) } },
  });
  const match = bestMatch<DedupeCandidate & { id: string }>(
    rows.map((r) => ({ id: r.id, amountPaise: r.amountPaise, direction: r.direction, occurredAt: r.occurredAt, timeKnown: r.timeKnown, upiRefId: r.upiRefId, sources: safeArr(r.sources) })),
    { amountPaise, direction, timestamp: p.timestamp, timeKnown: p.timeKnown, upiRefId: p.upiRefId, upiApp: p.upiApp },
  );
  if (match) {
    const row = rows.find((r) => r.id === match.id)!;
    return { tx: await mergeInto(row, p), merged: true };
  }

  // 2) create (UTR unique constraint protects against two simultaneous deliveries)
  const isUpi = WALLET_APPS.has(p.upiApp) || /\bupi\b|vpa|@[a-z]+/i.test(raw);
  try {
    const tx = await prisma.transaction.create({
      data: {
        channel: isUpi ? 'UPI' : 'BANK', direction, amountPaise, occurredAt: p.timestamp, timeKnown: p.timeKnown,
        counterparty: p.merchantOrCounterparty, upiRefId: p.upiRefId, upiApp: p.upiApp, sources: JSON.stringify([p.upiApp]),
        bank: p.bank, accountLast4: p.accountLast4, isAtm: p.isAtmWithdrawal, rawText: raw.slice(0, 2000),
        ...(p.isAtmWithdrawal ? { excludeFromTotals: true, category: 'Transfers', subcategory: 'ATM withdrawal', classifiedBy: 'RULE' } : {}),
      },
    });
    return { tx, merged: false };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && p.upiRefId) {
      const existing = await prisma.transaction.findUnique({ where: { upiRefId_direction: { upiRefId: p.upiRefId, direction } } });
      if (existing) return { tx: await mergeInto(existing, p), merged: true };
    }
    throw e;
  }
}

const safeArr = (s: string): string[] => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch { return []; } };

/** Fill gaps in the stored transaction with whatever the newer message knows. Never overwrites user edits. */
async function mergeInto(existing: Transaction, p: ParsedUpi): Promise<Transaction> {
  const sources = new Set(safeArr(existing.sources));
  sources.add(p.upiApp);
  const data: Prisma.TransactionUncheckedUpdateInput = { sources: JSON.stringify([...sources]) };

  if (!existing.upiRefId && p.upiRefId) data.upiRefId = p.upiRefId;
  const better = p.merchantOrCounterparty && !isVpa(p.merchantOrCounterparty);
  if (!existing.counterparty || (isVpa(existing.counterparty) && better)) data.counterparty = p.merchantOrCounterparty ?? existing.counterparty;
  if ((!existing.upiApp || existing.upiApp === 'Bank SMS' || existing.upiApp === 'Unknown') && WALLET_APPS.has(p.upiApp)) data.upiApp = p.upiApp;
  if (!existing.bank && p.bank) data.bank = p.bank;
  if (!existing.accountLast4 && p.accountLast4) data.accountLast4 = p.accountLast4;
  if (!existing.timeKnown && p.timeKnown) { data.occurredAt = p.timestamp; data.timeKnown = true; }
  if (p.isAtmWithdrawal && !existing.isAtm) Object.assign(data, { isAtm: true, excludeFromTotals: true, category: 'Transfers', subcategory: 'ATM withdrawal', classifiedBy: 'RULE' });
  if (p.amountPaise !== existing.amountPaise) data.note = [existing.note, `Amount mismatch: another source said ₹${((p.amountPaise ?? 0) / 100).toFixed(2)}`].filter(Boolean).join(' · ');

  try {
    return await prisma.transaction.update({ where: { id: existing.id }, data });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      delete data.upiRefId; // that UTR already belongs to another row; keep the rest of the merge
      return prisma.transaction.update({ where: { id: existing.id }, data });
    }
    throw e;
  }
}
