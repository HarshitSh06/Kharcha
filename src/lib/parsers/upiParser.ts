/**
 * Two-stage UPI message parser.
 *   Stage 1 – deterministic regex (parseUpiRegex): fast, free, offline, covers GPay / PhonePe / Paytm / BHIM
 *             notifications and the common bank SMS shapes (HDFC, SBI, ICICI, Axis, Kotak, PNB …).
 *   Stage 2 – LLM fallback (parseUpi): only when stage-1 confidence < LOW_CONFIDENCE.
 *
 * This file has no runtime imports so it is trivially unit-testable.
 */

export type Direction = 'DEBIT' | 'CREDIT';
export type UpiApp = 'GPay' | 'PhonePe' | 'Paytm' | 'BHIM' | 'Bank SMS' | 'Unknown';

export interface ParseOptions {
  receivedAt?: Date;
  /** Android package name of the notifying app, e.g. com.phonepe.app */
  packageName?: string;
  title?: string;
  /** SMS sender header, e.g. "AX-HDFCBK" */
  sender?: string;
}

export interface ParsedUpi {
  isTransaction: boolean;
  amountPaise: number | null;
  direction: Direction | null;
  merchantOrCounterparty: string | null;
  upiRefId: string | null;
  upiApp: UpiApp;
  bank: string | null;
  accountLast4: string | null;
  timestamp: Date;
  /** false when only a date (no clock time) was found in the message */
  timeKnown: boolean;
  isAtmWithdrawal: boolean;
  confidence: number;
  method: 'REGEX' | 'LLM' | 'REGEX+LLM';
  notes: string[];
}

/** Shape the LLM extractor returns (see lib/ai/classifier.ts). */
export interface LlmExtraction {
  isTransaction: boolean;
  amount: number | null;
  direction: Direction | null;
  counterparty: string | null;
  upiRefId: string | null;
  upiApp: UpiApp | null;
  timestamp: string | null;
  isAtmWithdrawal: boolean;
  confidence: number;
}

export const LOW_CONFIDENCE = 0.7;
const IST_MS = 5.5 * 3600_000;
const MAX_PAISE = 2_000_000_000; // ₹2 crore – fits a 32-bit Int column

/* ───────────────────────────── helpers ───────────────────────────── */

function normalize(raw: string): string {
  return raw
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/₹/g, ' Rs. ')
    .replace(/\bINR\b/gi, ' Rs. ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NON_TXN: RegExp[] = [
  /\botp\b/i,
  /one[- ]time password/i,
  /verification code/i,
  /\bwill be (?:debited|credited|auto[- ]?debited)\b/i,
  /\b(?:collect|payment|money) request\b/i,
  /\b(?:has )?requested\b/i,
  /\b(?:failed|declined|unsuccessful|not successful|could not be processed|was unsuccessful)\b/i,
  /\b(?:statement|due date|minimum amount due|credit limit)\b/i,
  /\b(?:offer|cashback up to|get up to|win up to|click here|apply now)\b/i,
];

const LOOKS_FINANCIAL = /\b(?:rs\.?\s*[\d,]+|debited|credited|paid|received|sent|withdrawn|spent)\b/i;

function extractAmount(t: string): number | null {
  const re = /\brs\.?\s*([\d,]+(?:\.\d{1,2})?)/gi;
  for (const m of t.matchAll(re)) {
    const before = t.slice(Math.max(0, (m.index ?? 0) - 28), m.index ?? 0);
    if (/(?:avl|avail\w*|bal\w*|limit)\W.{0,18}$/i.test(before)) continue; // skip "Avl Bal Rs 1234"
    const v = toPaise(m[1]);
    if (v) return v;
  }
  const alt = t.match(/\b(?:debited|credited|paid|sent|received)\s+(?:by|for|with|of)\s+(?:rs\.?\s*)?([\d,]+(?:\.\d{1,2})?)/i);
  return alt ? toPaise(alt[1]) : null;
}

function toPaise(s: string): number | null {
  const n = parseFloat(s.replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  const p = Math.round(n * 100);
  return p <= MAX_PAISE ? p : null;
}

const DEBIT_RE = /\b(?:debited|sent|paid|spent|withdrawn|withdrawal|wdl|purchase|deducted|trf to|transferred to)\b/i;
const DEBIT_EXTRA = /\bpayment of rs\.?\s*[\d,.]+\s+(?:to|towards)\b/i;
const CREDIT_RE = /\b(?:credit alert|credited|received|deposited|refunded|refund|reversed|cashback)\b/i;

function detectDirection(t: string): Direction | null {
  if (/\b(?:paid|sent|transferred)\s+you\b/i.test(t)) return 'CREDIT';
  const idx = (re: RegExp) => {
    const i = t.search(re);
    return i < 0 ? Infinity : i;
  };
  const d = Math.min(idx(DEBIT_RE), idx(DEBIT_EXTRA));
  const c = idx(CREDIT_RE);
  if (d === Infinity && c === Infinity) return null;
  return d < c ? 'DEBIT' : 'CREDIT';
}

function extractRef(t: string): { id: string; ctx: boolean } | null {
  const a = t.match(/UPI\/(?:P2M|P2P|P2A|COLLECT)\/(\d{12})\b/i);
  if (a) return { id: a[1], ctx: true };
  const b = t.match(
    /\b(?:UTR|RRN|UPI\s*Ref(?:erence)?(?:\s*(?:No|Number|ID))?|Ref(?:erence)?\s*(?:No|Number|ID)?|Txn\s*ID|Transaction\s*ID|UPI)\b[\s.:#-]*(\d{12})\b/i,
  );
  if (b) return { id: b[1], ctx: true };
  const c = t.match(/(?<![\d+])(\d{12})(?!\d)/);
  return c ? { id: c[1], ctx: false } : null;
}

const END = String.raw`(?=\s+(?:on|via|using|from|ref|refno|upi|utr|txn|dated|date|if|not|call|avl|bal|a\/c|ac|acct|credited|debited|is|has|was|successful(?:ly)?|completed|sms|block|for|in\s+your)\b|\s*[;,(\[]|\.(?:\s|$)|\s*$)`;
const NAME = String.raw`([A-Za-z0-9][A-Za-z0-9 &'._\-\/@]{1,60}?)`;
const re = (src: string) => new RegExp(src, 'i');

const BAD_NAME = /\b(?:a\/c|acct|account)\b|\bxx?\d{2,}|^(?:your|you|self|the|upi|vpa)$/i;

function tidy(s: string | undefined): string | null {
  if (!s) return null;
  let n = s.replace(/\s+/g, ' ').replace(/^[\s:;,\-–]+/, '').replace(/[\s:;,\-–._]+$/, '').trim();
  n = n.replace(/\s+(?:upi|ref|txn|on)$/i, '');
  if (n.length < 2 || n.length > 80 || /^\d+$/.test(n) || BAD_NAME.test(n)) return null;
  if (!/[a-z]/.test(n) && /[A-Z]/.test(n) && !n.includes('@')) n = n.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return n;
}

function extractCounterparty(t: string, dir: Direction | null): string | null {
  const tries: Array<RegExp | null> = [
    /UPI\/(?:P2M|P2P|P2A|COLLECT)\/\d{12}\/([^/]+?)(?:\s+(?:Not|If|SMS)\b|\/|$)/i, // Axis
    /\b(?:to|from|towards)\s+(?:VPA\s+)?([a-z0-9._\-]{2,}@[a-z][a-z0-9.]{1,})/i, // any VPA
    /\btrf\s+to\s+(.+?)\s+ref\s*no\b/i, // SBI
    dir === 'CREDIT' ? /^(?:.*?:\s*)?([A-Za-z][A-Za-z .'\-]{1,40}?)\s+(?:paid|sent|transferred)\s+you\b/i : null, // "Rahul paid you ₹500"
    dir === 'DEBIT' ? re(String.raw`\bto\s+(?!VPA\b)([A-Za-z0-9][A-Za-z0-9 &'._\-\/]*?)\s+on\s+\d`) : null, // HDFC "To SWIGGY On 10/12/26"
    dir === 'DEBIT' ? re(String.raw`;\s*${NAME}\s+credited\b`) : null, // ICICI "…; SWIGGY credited."
    re(String.raw`\b(?:paid|sent|transferred|payment of)\s+(?:rs\.?\s*[\d,.]+\s+)?(?:successfully\s+)?to\s+(?!VPA\b|your\b|a\/c\b)${NAME}${END}`),
    dir === 'CREDIT' ? re(String.raw`\bfrom\s+(?!VPA\b|your\b|a\/c\b)${NAME}${END}`) : null,
    dir === 'DEBIT' ? re(String.raw`\b(?:at|@)\s+${NAME}${END}`) : null, // card spends
    dir === 'DEBIT' ? re(String.raw`\bto\s+(?!VPA\b|your\b|a\/c\b|the\b)${NAME}${END}`) : null, // last resort
  ];
  for (const r of tries) {
    if (!r) continue;
    const m = t.match(r);
    const n = tidy(m?.[1]);
    if (n) return n;
  }
  return null;
}

const BANKS: Array<[RegExp, string]> = [
  [/hdfc/i, 'HDFC Bank'], [/\bsbi\b|state bank/i, 'SBI'], [/icici/i, 'ICICI Bank'], [/\baxis\b/i, 'Axis Bank'],
  [/kotak/i, 'Kotak Bank'], [/\bpnb\b|punjab national/i, 'PNB'], [/bank of baroda|\bbob\b/i, 'Bank of Baroda'],
  [/yes\s?bank|\byesbnk\b/i, 'Yes Bank'], [/idfc/i, 'IDFC First'], [/canara/i, 'Canara Bank'], [/union bank/i, 'Union Bank'],
  [/indusind/i, 'IndusInd'], [/federal/i, 'Federal Bank'], [/\bidbi\b/i, 'IDBI'], [/bank of india|\bboi\b/i, 'Bank of India'],
  [/paytm payments bank/i, 'Paytm Payments Bank'], [/\bau small|aubank/i, 'AU Small Finance'],
];

function detectBank(t: string, sender?: string): string | null {
  const hay = `${sender ?? ''} ${t.replace(/\S+@\S+/g, ' ')}`; // ignore VPA handles like zomato@icici
  for (const [r, n] of BANKS) if (r.test(hay)) return n;
  return null;
}

function detectApp(t: string, o: ParseOptions): UpiApp {
  const p = (o.packageName ?? '').toLowerCase();
  if (p) {
    if (p.includes('nbu.paisa') || p.includes('google.android.apps.walletnfcrel')) return 'GPay';
    if (p.includes('phonepe')) return 'PhonePe';
    if (p.includes('paytm')) return 'Paytm';
    if (p.includes('npci') || p.includes('bhim')) return 'BHIM';
    if (/mms|messag|sms|telephony/.test(p)) return 'Bank SMS';
  }
  const hay = `${o.title ?? ''} ${t}`.toLowerCase();
  if (/google\s?pay|\bgpay\b|\bg pay\b/.test(hay)) return 'GPay';
  if (/phone\s?pe/.test(hay)) return 'PhonePe';
  if (/paytm/.test(hay) && !/payments bank/.test(hay)) return 'Paytm';
  if (/\bbhim\b/.test(hay)) return 'BHIM';
  if (o.sender || /\b(?:bank|a\/c|acct|account)\b|\bxx\d{3,4}\b/.test(hay)) return 'Bank SMS';
  return 'Unknown';
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

interface DateParts { y: number; m: number; d: number }
function extractDate(t: string): DateParts | null {
  const year = (s: string) => (s.length === 2 ? 2000 + parseInt(s, 10) : parseInt(s, 10));
  const num = t.match(/(?<![\d.])(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})(?![\d])/);
  if (num) {
    const d = parseInt(num[1], 10);
    const m = parseInt(num[2], 10);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) return { d, m, y: year(num[3]) };
  }
  const txt = t.match(/\b(\d{1,2})[\s\-]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-,]*(\d{4}|\d{2})\b/i);
  if (txt) {
    const d = parseInt(txt[1], 10);
    if (d >= 1 && d <= 31) return { d, m: MONTHS[txt[2].toLowerCase()], y: year(txt[3]) };
  }
  return null;
}

function extractTime(t: string): { hh: number; mm: number; ss: number } | null {
  const m = t.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!m) return null;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const ss = m[3] ? parseInt(m[3], 10) : 0;
  const ap = m[4]?.toLowerCase();
  if (ap === 'pm' && hh < 12) hh += 12;
  if (ap === 'am' && hh === 12) hh = 0;
  return hh < 24 && mm < 60 && ss < 60 ? { hh, mm, ss } : null;
}

const istToDate = (y: number, m: number, d: number, hh = 0, mm = 0, ss = 0) => new Date(Date.UTC(y, m - 1, d, hh, mm, ss) - IST_MS);
const istDay = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);

/* ───────────────────────────── stage 1 ───────────────────────────── */

export function parseUpiRegex(raw: string, opts: ParseOptions = {}): ParsedUpi {
  const receivedAt = opts.receivedAt ?? new Date();
  const t = normalize(raw);
  const base: ParsedUpi = {
    isTransaction: false, amountPaise: null, direction: null, merchantOrCounterparty: null, upiRefId: null,
    upiApp: 'Unknown', bank: null, accountLast4: null, timestamp: receivedAt, timeKnown: true,
    isAtmWithdrawal: false, confidence: 0, method: 'REGEX', notes: [],
  };

  if (!t || !/\d/.test(t) || !LOOKS_FINANCIAL.test(t)) {
    base.notes.push('no financial keywords');
    return base;
  }
  if (NON_TXN.some((r) => r.test(t))) {
    base.notes.push('matched non-transaction pattern (OTP / request / failure / promo)');
    return base;
  }

  const amountPaise = extractAmount(t);
  const direction = detectDirection(t);
  const ref = extractRef(t);
  const counterparty = extractCounterparty(t, direction);
  const upiApp = detectApp(t, opts);
  const bank = detectBank(t, opts.sender);
  const acct = t.match(/\b(?:a\/c|acct|account|ac|card)\s*(?:no\.?|number)?\s*[:\-]?\s*(?:[*xX.]+\s*)?(\d{3,4})\b/i);
  const isAtm = /\b(?:atm|nfs|cash\s*(?:wdl|withdrawal|w\/d))\b/i.test(t);

  const date = extractDate(t);
  const time = extractTime(t);
  let timestamp = receivedAt;
  let timeKnown = true;
  let dateOk = false;
  if (date) {
    const stamp = time ? istToDate(date.y, date.m, date.d, time.hh, time.mm, time.ss) : istToDate(date.y, date.m, date.d, 12);
    const future = stamp.getTime() - receivedAt.getTime() > 2 * 86_400_000;
    if (!future) {
      dateOk = true;
      if (time) timestamp = stamp;
      else if (istDay(stamp) === istDay(receivedAt)) timestamp = receivedAt;
      else { timestamp = stamp; timeKnown = false; }
    } else base.notes.push('date in the future – using received time');
  }

  let score = 0;
  if (amountPaise) score += 0.35;
  if (direction) score += 0.2;
  if (counterparty) score += 0.15;
  if (ref) score += ref.ctx ? 0.15 : 0.08;
  if (dateOk) score += 0.05;
  if (upiApp !== 'Unknown' || bank) score += 0.05;
  if (/\b(?:debited|credited|paid|received|sent|withdrawn|spent)\b/i.test(t)) score += 0.05;

  return {
    ...base,
    isTransaction: true,
    amountPaise,
    direction,
    merchantOrCounterparty: counterparty,
    upiRefId: ref?.id ?? null,
    upiApp,
    bank,
    accountLast4: acct?.[1] ?? null,
    timestamp,
    timeKnown,
    isAtmWithdrawal: isAtm && direction === 'DEBIT',
    confidence: Math.min(1, Math.round(score * 100) / 100),
  };
}

/* ───────────────────────────── stage 2 ───────────────────────────── */

export interface ParseHooks {
  /** Set false to skip the LLM stage entirely. */
  allowLlm?: boolean;
  /** Inject an extractor (tests). Defaults to the configured provider via lib/ai/service. */
  llm?: (raw: string) => Promise<LlmExtraction | null>;
}

export async function parseUpi(raw: string, opts: ParseOptions = {}, hooks: ParseHooks = {}): Promise<ParsedUpi> {
  const regex = parseUpiRegex(raw, opts);
  const decisive = regex.isTransaction && regex.confidence >= LOW_CONFIDENCE && regex.amountPaise && regex.direction;
  const hopeless = !regex.isTransaction && regex.notes.some((n) => n.startsWith('matched non-transaction') || n === 'no financial keywords');
  if (decisive || hopeless || hooks.allowLlm === false) return regex;

  let ex: LlmExtraction | null = null;
  try {
    const run = hooks.llm ?? (async (r: string) => (await import('../ai/service')).llmExtract(r));
    ex = await run(raw);
  } catch (e) {
    regex.notes.push(`LLM fallback failed: ${e instanceof Error ? e.message : String(e)}`);
    return regex;
  }
  if (!ex) {
    regex.notes.push('LLM fallback unavailable (no provider configured)');
    return regex;
  }
  return mergeLlm(regex, ex, opts);
}

function mergeLlm(rx: ParsedUpi, ex: LlmExtraction, opts: ParseOptions): ParsedUpi {
  if (!ex.isTransaction) return { ...rx, isTransaction: false, method: 'LLM', notes: [...rx.notes, 'LLM: not a transaction'] };

  const out: ParsedUpi = { ...rx, isTransaction: true, method: rx.amountPaise || rx.direction ? 'REGEX+LLM' : 'LLM', notes: [...rx.notes, 'filled gaps with LLM'] };
  if (!out.amountPaise && ex.amount) out.amountPaise = toPaise(String(ex.amount));
  if (!out.direction && ex.direction) out.direction = ex.direction;
  if (!out.merchantOrCounterparty) out.merchantOrCounterparty = tidy(ex.counterparty ?? undefined);
  if (!out.upiRefId && ex.upiRefId && /^\d{12}$/.test(ex.upiRefId)) out.upiRefId = ex.upiRefId;
  if (out.upiApp === 'Unknown' && ex.upiApp) out.upiApp = ex.upiApp;
  if (ex.timestamp) {
    const d = new Date(ex.timestamp);
    const receivedAt = opts.receivedAt ?? new Date();
    if (!Number.isNaN(d.getTime()) && d.getTime() - receivedAt.getTime() < 2 * 86_400_000) {
      out.timestamp = d;
      out.timeKnown = /T\d{2}:\d{2}/.test(ex.timestamp);
    }
  }
  out.isAtmWithdrawal = out.isAtmWithdrawal || (ex.isAtmWithdrawal && out.direction === 'DEBIT');
  out.confidence = Math.max(rx.confidence, Math.min(0.9, ex.confidence * 0.9));
  if (!out.amountPaise || !out.direction) out.confidence = Math.min(out.confidence, 0.4);
  return out;
}

/** Strip phone numbers and card/account-like digit runs before sending text to a third-party LLM. */
export function redactForLlm(raw: string): string {
  return raw
    .replace(/(?<![\d])(?:\+?91[\s-]?)?[6-9]\d{9}(?![\d])/g, '[PHONE]')
    .replace(/\b\d{13,19}\b/g, '[CARD]')
    .replace(/\b\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}\b/g, '[CARD]');
}
