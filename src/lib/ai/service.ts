/** DB-aware glue around classifier.ts: settings, key storage, merchant rules, classification & extraction. */
import type { Transaction } from '@prisma/client';
import { prisma } from '../db';
import { decrypt, encrypt, generateToken, keyHint } from '../crypto';
import { classifyTransaction, extractTransactionWithLLM, transcribeImage, type AiConfig, type Provider } from './classifier';
import type { Classification } from './categories';
import { ruleClassify } from './rules';
import type { LlmExtraction } from '../parsers/upiParser';

export async function getSettings() {
  return prisma.appSettings.upsert({ where: { id: 'singleton' }, update: {}, create: { id: 'singleton' } });
}

function storedKey(enc: string | null): string | null {
  if (!enc) return null;
  try { return decrypt(enc); } catch { return null; }
}

export async function getAiConfig(): Promise<AiConfig | null> {
  const s = await getSettings();
  const provider = (s.aiProvider === 'gemini' ? 'gemini' : 'openai') as Provider;
  const apiKey = storedKey(provider === 'openai' ? s.openaiKeyEnc : s.geminiKeyEnc) || (provider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY);
  if (!apiKey) return null;
  return { provider, model: provider === 'openai' ? s.openaiModel : s.geminiModel, apiKey };
}

/** What the Settings screen may see: never the key itself. */
export async function getPublicAiSettings() {
  const s = await getSettings();
  const o = storedKey(s.openaiKeyEnc) || process.env.OPENAI_API_KEY || null;
  const g = storedKey(s.geminiKeyEnc) || process.env.GEMINI_API_KEY || null;
  return {
    provider: s.aiProvider as Provider,
    openaiModel: s.openaiModel,
    geminiModel: s.geminiModel,
    openaiKey: o ? { hint: keyHint(o), source: (s.openaiKeyEnc ? 'saved' : 'env') as 'saved' | 'env' } : null,
    geminiKey: g ? { hint: keyHint(g), source: (s.geminiKeyEnc ? 'saved' : 'env') as 'saved' | 'env' } : null,
    autoClassify: s.autoClassify,
    llmParseFallback: s.llmParseFallback,
  };
}

export async function saveApiKey(provider: Provider, apiKey: string) {
  const enc = encrypt(apiKey.trim());
  await getSettings();
  await prisma.appSettings.update({ where: { id: 'singleton' }, data: provider === 'openai' ? { openaiKeyEnc: enc } : { geminiKeyEnc: enc } });
}

export async function clearApiKey(provider: Provider) {
  await getSettings();
  await prisma.appSettings.update({ where: { id: 'singleton' }, data: provider === 'openai' ? { openaiKeyEnc: null } : { geminiKeyEnc: null } });
}

/* ── ingest token ── */
export async function getIngestToken(opts: { create?: boolean } = {}): Promise<string | null> {
  const s = await getSettings();
  const t = storedKey(s.ingestTokenEnc);
  if (t || !opts.create) return t;
  return rotateIngestToken();
}
export async function rotateIngestToken(): Promise<string> {
  const token = generateToken();
  await getSettings();
  await prisma.appSettings.update({ where: { id: 'singleton' }, data: { ingestTokenEnc: encrypt(token) } });
  return token;
}

/* ── merchant rules ("remember my correction") ── */
export const merchantKey = (name: string | null | undefined): string =>
  (name ?? '').toLowerCase().replace(/@.*$/, '').replace(/[^a-z0-9]+/g, '').replace(/\d{3,}$/, '').slice(0, 40);

export async function rememberMerchantRule(merchant: string | null | undefined, category: string, subcategory: string | null, displayName: string | null) {
  const key = merchantKey(merchant);
  if (key.length < 3) return;
  await prisma.merchantRule.upsert({
    where: { key },
    update: { category, subcategory, displayName },
    create: { key, category, subcategory, displayName },
  });
}

/* ── classification ── */
export type ClassifyBy = 'USER_RULE' | 'RULE' | 'AI';
export interface Classified extends Classification { by: ClassifyBy }

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

export async function classifyInput(
  input: { merchant: string | null; note?: string | null; amountPaise: number; direction: string; channel: string; upiApp?: string | null },
  opts: { allowAi?: boolean; aiTimeoutMs?: number } = {},
): Promise<Classified | null> {
  const key = merchantKey(input.merchant);
  if (key.length >= 3) {
    const rule = await prisma.merchantRule.findUnique({ where: { key } });
    if (rule) {
      return {
        category: rule.category as Classification['category'], subcategory: rule.subcategory ?? '',
        normalizedMerchant: rule.displayName ?? input.merchant ?? '', confidence: 1, tags: [], by: 'USER_RULE',
      };
    }
  }
  const r = ruleClassify(input.merchant ?? input.note);
  if (r) return { ...r, by: 'RULE' };

  if (opts.allowAi === false) return null;
  const settings = await getSettings();
  if (!settings.autoClassify) return null;
  const cfg = await getAiConfig();
  if (!cfg) return null;
  try {
    const c = await withTimeout(classifyTransaction(input, cfg), opts.aiTimeoutMs ?? 12_000);
    return c ? { ...c, by: 'AI' } : null;
  } catch (e) {
    console.warn('[classify] AI failed:', e instanceof Error ? e.message : e);
    return null;
  }
}

export async function classifyAndStore(tx: Transaction, opts: { force?: boolean } = {}): Promise<Transaction> {
  if (!opts.force && tx.category) return tx;
  if (tx.classifiedBy === 'USER' && !opts.force) return tx;
  const c = await classifyInput({
    merchant: tx.counterparty, note: tx.note, amountPaise: tx.amountPaise, direction: tx.direction, channel: tx.channel, upiApp: tx.upiApp,
  });
  if (!c) return tx;
  return prisma.transaction.update({
    where: { id: tx.id },
    data: {
      category: c.category, subcategory: c.subcategory || null, normalizedMerchant: c.normalizedMerchant || tx.normalizedMerchant,
      tags: JSON.stringify(c.tags), confidence: c.confidence, classifiedBy: c.by,
    },
  });
}

/* ── parser fallback + screenshot OCR ── */
export async function llmExtract(raw: string): Promise<LlmExtraction | null> {
  const s = await getSettings();
  if (!s.llmParseFallback) return null;
  const cfg = await getAiConfig();
  if (!cfg) return null;
  return extractTransactionWithLLM(raw, cfg);
}

export async function transcribeScreenshot(image: { mimeType: string; base64: string }): Promise<string> {
  const cfg = await getAiConfig();
  if (!cfg) throw new Error('Screenshot import needs an AI provider. Add an API key in Settings → AI.');
  return transcribeImage(image, cfg);
}
