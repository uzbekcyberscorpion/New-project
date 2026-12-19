import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Executor, type Tx } from "@/db";
import { cashAccounts, cashLedger, customers, partyLedger, payments, shipments, suppliers } from "@/db/schema";
import { AppError, invalid, invalidState, notFound } from "./errors";
import { dec, type Dec, toMoney } from "./money";
import { type Ctx, requirePermission } from "./permissions";
import { getCustomer, getSupplier } from "./catalog";
import { audit, nextNumber, orgScope } from "./util";
import { currencySchema, optionalText, parse, positiveMoneySchema, uuidSchema } from "./validation";

export type PaymentKind = (typeof payments.$inferSelect)["kind"];

export const PAYMENT_KIND_LABELS: Record<PaymentKind, string> = {
  customer_in: "Mijozdan to'lov",
  supplier_out: "Ta'minotchiga to'lov",
  expense: "Xarajat",
  income: "Boshqa kirim",
  transfer: "O'tkazma",
};

/** Hisobni bloklaydi (bir vaqtdagi to'lovlar navbat bilan bajariladi). */
async function lockCashAccount(tx: Tx, ctx: Ctx, id: string) {
  const [a] = await tx.select().from(cashAccounts).where(orgScope(cashAccounts, ctx, id)).for("update");
  if (!a) throw notFound("Hisob");
  return a;
}

export async function cashBalance(ex: Executor, accountId: string): Promise<Dec> {
  const [r] = await ex
    .select({ b: sql<string>`coalesce(sum(${cashLedger.amount}), 0)` })
    .from(cashLedger)
    .where(eq(cashLedger.cashAccountId, accountId));
  return dec(r?.b);
}

/** Hisobdan pul chiqaradi; qoldiq yetmasa — xato (kassa manfiy bo'lmaydi). */
async function debitAccount(tx: Tx, ctx: Ctx, accountId: string, amount: Dec, paymentId: string) {
  const acc = await lockCashAccount(tx, ctx, accountId);
  const bal = await cashBalance(tx, accountId);
  if (bal.lessThan(amount)) {
    throw new AppError(
      "VALIDATION",
      `"${acc.name}" hisobida mablag' yetarli emas: qoldiq ${bal.toFixed(2)} ${acc.currency}, kerak ${amount.toFixed(2)} ${acc.currency}`,
    );
  }
  await tx.insert(cashLedger).values({ orgId: ctx.orgId, cashAccountId: accountId, amount: toMoney(amount.negated()), paymentId });
}

async function creditAccount(tx: Tx, ctx: Ctx, accountId: string, amount: Dec, paymentId: string) {
  await lockCashAccount(tx, ctx, accountId);
  await tx.insert(cashLedger).values({ orgId: ctx.orgId, cashAccountId: accountId, amount: toMoney(amount), paymentId });
}

async function activeAccount(tx: Tx, ctx: Ctx, id: string) {
  const a = await lockCashAccount(tx, ctx, id);
  if (!a.active) throw invalid(`"${a.name}" hisobi faol emas`);
  return a;
}

const base = {
  cashAccountId: uuidSchema,
  amount: positiveMoneySchema("Summa"),
  note: optionalText(500),
};

const paymentSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("customer_in"),
    ...base,
    customerId: uuidSchema,
    // Mijoz qarzi boshqa valyutada bo'lsa (masalan, qarz USD da, to'lov so'mda)
    settledCurrency: currencySchema.optional().nullable(),
    settledAmount: positiveMoneySchema("Yopiladigan qarz summasi").optional().nullable(),
  }),
  z.object({
    kind: z.literal("supplier_out"),
    ...base,
    supplierId: uuidSchema,
    settledCurrency: currencySchema.optional().nullable(),
    settledAmount: positiveMoneySchema("Yopiladigan qarz summasi").optional().nullable(),
    shipmentId: uuidSchema.optional().nullable(),
  }),
  z.object({
    kind: z.literal("expense"),
    ...base,
    expenseCategory: z.string().trim().min(1, "Xarajat turini kiriting").max(100),
    // Partiyaga oid xarajat (masalan, bojxona naqd to'langan)
    shipmentId: uuidSchema.optional().nullable(),
  }),
  z.object({
    kind: z.literal("income"),
    ...base,
    expenseCategory: z.string().trim().min(1, "Kirim turini kiriting").max(100),
  }),
  z.object({
    kind: z.literal("transfer"),
    ...base,
    toCashAccountId: uuidSchema,
    // Boshqa valyutadagi hisobga tushgan summa (valyuta ayirboshlash)
    toAmount: positiveMoneySchema("Qabul qilingan summa").optional().nullable(),
  }),
]);
export type PaymentInput = z.input<typeof paymentSchema>;

function settlement(accountCurrency: string, amount: string, settledCurrency?: string | null, settledAmount?: string | null) {
  const cur = settledCurrency ?? accountCurrency;
  if (cur === accountCurrency) {
    if (settledAmount && dec(settledAmount).comparedTo(amount) !== 0) {
      throw invalid("Bir xil valyutada yopiladigan summa to'lov summasiga teng bo'lishi kerak");
    }
    return { currency: cur, amount: dec(amount) };
  }
  if (!settledAmount) throw invalid(`Qarzdan qancha ${cur} yopilishini kiriting`);
  return { currency: cur, amount: dec(settledAmount) };
}

/**
 * To'lovni tranzaksiya ichida yozadi (sotuv kabi boshqa hujjatlar ham ishlatadi).
 * Ruxsat tekshiruvi chaqiruvchida.
 */
export async function recordPaymentTx(tx: Tx, ctx: Ctx, data: z.output<typeof paymentSchema>, extra: { saleId?: string } = {}) {
  if (data.kind === "transfer") {
    // Ikki hisobni doim bir xil tartibda bloklaymiz (o'zaro kutib qolishning oldini olish)
    for (const id of [data.cashAccountId, data.toCashAccountId].sort()) await lockCashAccount(tx, ctx, id);
  }
  const acc = await activeAccount(tx, ctx, data.cashAccountId);
  const number = await nextNumber(tx, ctx.orgId, "payment", "T");
  const amount = dec(data.amount);
  const values: typeof payments.$inferInsert = {
    orgId: ctx.orgId,
    number,
    kind: data.kind,
    cashAccountId: acc.id,
    amount: toMoney(amount),
    note: data.note,
    saleId: extra.saleId ?? null,
    createdBy: ctx.userId,
  };
  let ledger: { partyType: "customer" | "supplier"; partyId: string; currency: string; amount: Dec } | null = null;
  let toAccount: { id: string; amount: Dec } | null = null;

  switch (data.kind) {
    case "customer_in": {
      await getCustomer(ctx, data.customerId, tx);
      const st = settlement(acc.currency, data.amount, data.settledCurrency, data.settledAmount);
      Object.assign(values, {
        partyType: "customer",
        partyId: data.customerId,
        settledCurrency: st.currency,
        settledAmount: toMoney(st.amount),
      });
      ledger = { partyType: "customer", partyId: data.customerId, currency: st.currency, amount: st.amount.negated() };
      break;
    }
    case "supplier_out": {
      await getSupplier(ctx, data.supplierId, tx);
      if (data.shipmentId) {
        const [s] = await tx.select({ id: shipments.id }).from(shipments).where(orgScope(shipments, ctx, data.shipmentId));
        if (!s) throw notFound("Partiya");
      }
      const st = settlement(acc.currency, data.amount, data.settledCurrency, data.settledAmount);
      Object.assign(values, {
        partyType: "supplier",
        partyId: data.supplierId,
        settledCurrency: st.currency,
        settledAmount: toMoney(st.amount),
        shipmentId: data.shipmentId ?? null,
      });
      ledger = { partyType: "supplier", partyId: data.supplierId, currency: st.currency, amount: st.amount.negated() };
      break;
    }
    case "expense": {
      if (data.shipmentId) {
        const [s] = await tx.select({ id: shipments.id }).from(shipments).where(orgScope(shipments, ctx, data.shipmentId));
        if (!s) throw notFound("Partiya");
      }
      Object.assign(values, { expenseCategory: data.expenseCategory, shipmentId: data.shipmentId ?? null });
      break;
    }
    case "income":
      Object.assign(values, { expenseCategory: data.expenseCategory });
      break;
    case "transfer": {
      if (data.toCashAccountId === data.cashAccountId) throw invalid("Hisobdan o'ziga o'tkazib bo'lmaydi");
      const to = await activeAccount(tx, ctx, data.toCashAccountId);
      let toAmount: Dec;
      if (to.currency === acc.currency) {
        if (data.toAmount && dec(data.toAmount).comparedTo(amount) !== 0) {
          throw invalid("Bir xil valyutadagi o'tkazmada summalar teng bo'lishi kerak");
        }
        toAmount = amount;
      } else {
        if (!data.toAmount) throw invalid(`"${to.name}" hisobiga tushgan summani (${to.currency}) kiriting`);
        toAmount = dec(data.toAmount);
      }
      Object.assign(values, { toCashAccountId: to.id, toAmount: toMoney(toAmount) });
      toAccount = { id: to.id, amount: toAmount };
      break;
    }
  }

  const [p] = await tx.insert(payments).values(values).returning();
  const outgoing = data.kind === "supplier_out" || data.kind === "expense" || data.kind === "transfer";
  if (outgoing) await debitAccount(tx, ctx, acc.id, amount, p!.id);
  else await creditAccount(tx, ctx, acc.id, amount, p!.id);
  if (toAccount) await creditAccount(tx, ctx, toAccount.id, toAccount.amount, p!.id);
  if (ledger) {
    await tx.insert(partyLedger).values({
      orgId: ctx.orgId,
      partyType: ledger.partyType,
      partyId: ledger.partyId,
      currency: ledger.currency,
      amount: toMoney(ledger.amount),
      refType: "payment",
      refId: p!.id,
      description: `To'lov ${number}`,
    });
  }
  await audit(tx, ctx, "create", "payment", p!.id, { number, ...data });
  return p!;
}

export async function recordPayment(ctx: Ctx, input: PaymentInput) {
  const data = parse(paymentSchema, input);
  requirePermission(ctx, data.kind === "customer_in" ? "payments.customer" : "payments.manage");
  return db.transaction((tx) => recordPaymentTx(tx, ctx, data));
}

/** To'lovni bekor qilish uchun teskari yozuvlar (tranzaksiya ichida). */
export async function reversePaymentTx(tx: Tx, ctx: Ctx, paymentId: string) {
  const [p] = await tx.select().from(payments).where(orgScope(payments, ctx, paymentId)).for("update");
  if (!p) throw notFound("To'lov");
  if (p.cancelled) throw invalidState("To'lov allaqachon bekor qilingan");
  const entries = await tx.select().from(cashLedger).where(eq(cashLedger.paymentId, p.id));
  for (const id of [...new Set(entries.map((e) => e.cashAccountId))].sort()) await lockCashAccount(tx, ctx, id);
  // Avval kirimlarni qaytaramiz (hisobdan chiqim) — qoldiq yetishini tekshirib
  for (const e of entries) {
    const amt = dec(e.amount);
    if (amt.greaterThan(0)) await debitAccount(tx, ctx, e.cashAccountId, amt, p.id);
  }
  for (const e of entries) {
    const amt = dec(e.amount);
    if (amt.lessThan(0)) await creditAccount(tx, ctx, e.cashAccountId, amt.negated(), p.id);
  }
  const ledger = await tx
    .select()
    .from(partyLedger)
    .where(and(eq(partyLedger.orgId, ctx.orgId), eq(partyLedger.refType, "payment"), eq(partyLedger.refId, p.id)));
  for (const l of ledger) {
    await tx.insert(partyLedger).values({
      orgId: ctx.orgId,
      partyType: l.partyType,
      partyId: l.partyId,
      currency: l.currency,
      amount: toMoney(dec(l.amount).negated()),
      refType: "payment_cancel",
      refId: p.id,
      description: `To'lov ${p.number} bekor qilindi`,
    });
  }
  await tx
    .update(payments)
    .set({ cancelled: true, cancelledAt: new Date(), cancelledBy: ctx.userId })
    .where(eq(payments.id, p.id));
  return p;
}

export async function cancelPayment(ctx: Ctx, paymentId: string, reason?: string) {
  requirePermission(ctx, "payments.manage");
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(payments).where(orgScope(payments, ctx, paymentId));
    if (!p) throw notFound("To'lov");
    if (p.saleId) throw invalidState("Sotuv paytidagi to'lov sotuvni bekor qilish orqali bekor qilinadi");
    await reversePaymentTx(tx, ctx, paymentId);
    await audit(tx, ctx, "cancel", "payment", paymentId, { number: p.number, reason: reason ?? null });
  });
}

// ---------- Qoldiqlar ----------

export interface CurrencyBalance {
  currency: string;
  balance: string;
}

/** Mijoz yoki ta'minotchi bilan hisob-kitob qoldig'i (valyutalar bo'yicha). */
export async function getPartyBalances(ctx: Ctx, partyType: "customer" | "supplier", partyId: string, ex: Executor = db) {
  const rows = await ex
    .select({ currency: partyLedger.currency, balance: sql<string>`sum(${partyLedger.amount})` })
    .from(partyLedger)
    .where(and(eq(partyLedger.orgId, ctx.orgId), eq(partyLedger.partyType, partyType), eq(partyLedger.partyId, partyId)))
    .groupBy(partyLedger.currency);
  return rows
    .map((r) => ({ currency: r.currency, balance: toMoney(dec(r.balance)) }))
    .filter((r) => !dec(r.balance).isZero());
}

export async function getPartyLedger(ctx: Ctx, partyType: "customer" | "supplier", partyId: string) {
  return db
    .select()
    .from(partyLedger)
    .where(and(eq(partyLedger.orgId, ctx.orgId), eq(partyLedger.partyType, partyType), eq(partyLedger.partyId, partyId)))
    .orderBy(desc(partyLedger.createdAt))
    .limit(500);
}

/** Barcha mijozlar/ta'minotchilar bo'yicha nol bo'lmagan qoldiqlar. */
export async function listPartyBalances(ctx: Ctx, partyType: "customer" | "supplier") {
  const nameTable = partyType === "customer" ? customers : suppliers;
  const rows = await db
    .select({
      partyId: partyLedger.partyId,
      name: nameTable.name,
      phone: nameTable.phone,
      currency: partyLedger.currency,
      balance: sql<string>`sum(${partyLedger.amount})`,
      lastAt: sql<Date>`max(${partyLedger.createdAt})`,
    })
    .from(partyLedger)
    .innerJoin(nameTable, eq(nameTable.id, partyLedger.partyId))
    .where(and(eq(partyLedger.orgId, ctx.orgId), eq(partyLedger.partyType, partyType)))
    .groupBy(partyLedger.partyId, nameTable.name, nameTable.phone, partyLedger.currency)
    .having(sql`sum(${partyLedger.amount}) <> 0`)
    .orderBy(desc(sql`sum(${partyLedger.amount})`));
  return rows.map((r) => ({ ...r, balance: toMoney(dec(r.balance)) }));
}

export async function listCashBalances(ctx: Ctx) {
  const rows = await db
    .select({
      id: cashAccounts.id,
      name: cashAccounts.name,
      type: cashAccounts.type,
      currency: cashAccounts.currency,
      active: cashAccounts.active,
      balance: sql<string>`coalesce(sum(${cashLedger.amount}), 0)`,
    })
    .from(cashAccounts)
    .leftJoin(cashLedger, eq(cashLedger.cashAccountId, cashAccounts.id))
    .where(eq(cashAccounts.orgId, ctx.orgId))
    .groupBy(cashAccounts.id)
    .orderBy(cashAccounts.name);
  return rows.map((r) => ({ ...r, balance: toMoney(dec(r.balance)) }));
}

export async function listPayments(ctx: Ctx, opts: { limit?: number } = {}) {
  return db
    .select({
      id: payments.id,
      number: payments.number,
      kind: payments.kind,
      amount: payments.amount,
      currency: cashAccounts.currency,
      accountName: cashAccounts.name,
      partyType: payments.partyType,
      partyId: payments.partyId,
      customerName: customers.name,
      supplierName: suppliers.name,
      expenseCategory: payments.expenseCategory,
      toAmount: payments.toAmount,
      note: payments.note,
      saleId: payments.saleId,
      cancelled: payments.cancelled,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .innerJoin(cashAccounts, eq(cashAccounts.id, payments.cashAccountId))
    .leftJoin(customers, and(eq(payments.partyType, "customer"), eq(customers.id, payments.partyId)))
    .leftJoin(suppliers, and(eq(payments.partyType, "supplier"), eq(suppliers.id, payments.partyId)))
    .where(eq(payments.orgId, ctx.orgId))
    .orderBy(desc(payments.createdAt))
    .limit(Math.min(opts.limit ?? 200, 1000));
}

export { paymentSchema };
