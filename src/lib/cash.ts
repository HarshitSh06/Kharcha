import type { Prisma, Transaction } from '@prisma/client';
import { prisma } from './db';
import { classifyAndStore } from './ai/service';

export type CashKind = 'EXPENSE' | 'INCOME' | 'ATM_WITHDRAWAL' | 'ADJUSTMENT';
const DAY = 86_400_000;

export async function cashBalancePaise(): Promise<number> {
  const [cr, dr] = await Promise.all([
    prisma.transaction.aggregate({ _sum: { amountPaise: true }, where: { channel: 'CASH', direction: 'CREDIT' } }),
    prisma.transaction.aggregate({ _sum: { amountPaise: true }, where: { channel: 'CASH', direction: 'DEBIT' } }),
  ]);
  return (cr._sum.amountPaise ?? 0) - (dr._sum.amountPaise ?? 0);
}

export interface CashInput {
  kind: CashKind;
  amountPaise?: number;
  /** ADJUSTMENT only: the cash the user actually counted */
  actualBalancePaise?: number;
  merchant?: string | null;
  note?: string | null;
  category?: string | null;
  occurredAt?: Date;
  clientId?: string | null;
  receiptFile?: string | null;
}

export class CashError extends Error {}

export async function addCash(input: CashInput): Promise<{ tx: Transaction; linked?: Transaction | null }> {
  if (input.clientId) {
    const dup = await prisma.transaction.findUnique({ where: { clientId: input.clientId } });
    if (dup) return { tx: dup, linked: dup.linkedTransactionId ? await prisma.transaction.findUnique({ where: { id: dup.linkedTransactionId } }) : null };
  }
  const occurredAt = input.occurredAt ?? new Date();
  const base = {
    channel: 'CASH', occurredAt, timeKnown: true, clientId: input.clientId ?? null, receiptFile: input.receiptFile ?? null,
    counterparty: input.merchant?.trim() || null, note: input.note?.trim() || null, sources: JSON.stringify(['Cash']),
  } satisfies Partial<Prisma.TransactionUncheckedCreateInput>;

  switch (input.kind) {
    case 'EXPENSE': {
      if (!input.amountPaise) throw new CashError('Enter an amount');
      let tx = await prisma.transaction.create({
        data: { ...base, direction: 'DEBIT', amountPaise: input.amountPaise, cashKind: 'EXPENSE', category: input.category || null, classifiedBy: input.category ? 'USER' : null },
      });
      if (!tx.category) tx = await classifyAndStore(tx);
      return { tx };
    }
    case 'INCOME': {
      if (!input.amountPaise) throw new CashError('Enter an amount');
      const tx = await prisma.transaction.create({
        data: { ...base, direction: 'CREDIT', amountPaise: input.amountPaise, cashKind: 'INCOME', category: input.category || 'Other', subcategory: 'Cash received', classifiedBy: 'USER' },
      });
      return { tx };
    }
    case 'ATM_WITHDRAWAL': {
      if (!input.amountPaise) throw new CashError('Enter an amount');
      return linkOrCreateAtm({ amountPaise: input.amountPaise, occurredAt, source: 'cash', base });
    }
    case 'ADJUSTMENT': {
      if (input.actualBalancePaise == null) throw new CashError('Enter the cash you counted');
      const diff = input.actualBalancePaise - (await cashBalancePaise());
      if (diff === 0) throw new CashError('Your cash already matches the ledger');
      const tx = await prisma.transaction.create({
        data: {
          ...base, direction: diff > 0 ? 'CREDIT' : 'DEBIT', amountPaise: Math.abs(diff), cashKind: 'ADJUSTMENT', category: 'Other',
          subcategory: 'Unaccounted cash', excludeFromTotals: true, classifiedBy: 'USER', note: input.note?.trim() || 'Balance adjustment',
        },
      });
      return { tx };
    }
  }
}

/**
 * ATM withdrawals are two legs of one event: money leaves the bank, cash enters the wallet.
 * Both legs are excludeFromTotals so spending is never double-counted. Whichever leg arrives first
 * (manual cash entry vs. the bank SMS) the second one links to it instead of creating a duplicate.
 */
export async function linkOrCreateAtm(args: {
  amountPaise: number;
  occurredAt: Date;
  source: 'cash' | 'bank';
  base?: Partial<Prisma.TransactionUncheckedCreateInput>;
  bankTx?: Transaction; // when source === 'bank'
}): Promise<{ tx: Transaction; linked: Transaction | null }> {
  const near = { gte: new Date(args.occurredAt.getTime() - 2 * DAY), lte: new Date(args.occurredAt.getTime() + 2 * DAY) };

  if (args.source === 'cash') {
    const bank = await prisma.transaction.findFirst({
      where: { channel: { in: ['UPI', 'BANK'] }, direction: 'DEBIT', isAtm: true, linkedTransactionId: null, amountPaise: args.amountPaise, occurredAt: near },
      orderBy: { occurredAt: 'desc' },
    });
    const cash = await prisma.transaction.create({
      data: {
        channel: 'CASH', direction: 'CREDIT', amountPaise: args.amountPaise, occurredAt: args.occurredAt, timeKnown: true, cashKind: 'ATM_WITHDRAWAL',
        category: 'Transfers', subcategory: 'ATM withdrawal', excludeFromTotals: true, isAtm: true, classifiedBy: 'USER', sources: JSON.stringify(['Cash']),
        clientId: (args.base?.clientId as string | null) ?? null, note: (args.base?.note as string | null) ?? null, receiptFile: (args.base?.receiptFile as string | null) ?? null,
        counterparty: 'ATM withdrawal', linkedTransactionId: bank?.id ?? null,
      },
    });
    if (bank) return { tx: cash, linked: await prisma.transaction.update({ where: { id: bank.id }, data: { linkedTransactionId: cash.id, excludeFromTotals: true } }) };
    // No bank leg yet: record a placeholder debit so the bank balance view stays honest; the SMS will merge into it.
    const placeholder = await prisma.transaction.create({
      data: {
        channel: 'BANK', direction: 'DEBIT', amountPaise: args.amountPaise, occurredAt: args.occurredAt, timeKnown: true, counterparty: 'ATM withdrawal',
        category: 'Transfers', subcategory: 'ATM withdrawal', excludeFromTotals: true, isAtm: true, classifiedBy: 'USER', sources: JSON.stringify(['Manual']), linkedTransactionId: cash.id,
      },
    });
    return { tx: await prisma.transaction.update({ where: { id: cash.id }, data: { linkedTransactionId: placeholder.id } }), linked: placeholder };
  }

  // source === 'bank': an ATM debit was just captured from SMS
  const bankTx = args.bankTx!;
  if (bankTx.linkedTransactionId) return { tx: bankTx, linked: await prisma.transaction.findUnique({ where: { id: bankTx.linkedTransactionId } }) };
  const cash = await prisma.transaction.findFirst({
    where: { channel: 'CASH', cashKind: 'ATM_WITHDRAWAL', amountPaise: args.amountPaise, occurredAt: near, OR: [{ linkedTransactionId: null }, { linkedTransactionId: { not: bankTx.id } }] },
    orderBy: { occurredAt: 'desc' },
  });
  if (cash) {
    // a manual placeholder bank leg may exist: fold the real SMS into it, i.e. drop the placeholder
    if (cash.linkedTransactionId) {
      const ph = await prisma.transaction.findUnique({ where: { id: cash.linkedTransactionId } });
      if (ph && ph.id !== bankTx.id && JSON.parse(ph.sources).includes('Manual')) await prisma.transaction.delete({ where: { id: ph.id } });
    }
    await prisma.transaction.update({ where: { id: cash.id }, data: { linkedTransactionId: bankTx.id } });
    return { tx: await prisma.transaction.update({ where: { id: bankTx.id }, data: { linkedTransactionId: cash.id, excludeFromTotals: true } }), linked: cash };
  }
  const created = await prisma.transaction.create({
    data: {
      channel: 'CASH', direction: 'CREDIT', amountPaise: args.amountPaise, occurredAt: bankTx.occurredAt, timeKnown: bankTx.timeKnown, cashKind: 'ATM_WITHDRAWAL',
      category: 'Transfers', subcategory: 'ATM withdrawal', excludeFromTotals: true, isAtm: true, classifiedBy: 'RULE', sources: JSON.stringify(['Auto']),
      counterparty: 'ATM withdrawal', linkedTransactionId: bankTx.id,
    },
  });
  return { tx: await prisma.transaction.update({ where: { id: bankTx.id }, data: { linkedTransactionId: created.id, excludeFromTotals: true } }), linked: created };
}
