import { and, asc, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { cashAccounts, customers, partyLedger, payments, products, saleItems, sales, warehouses } from "@/db/schema";
import { AppError, invalid, invalidState, notFound } from "./errors";
import { allocate, dec, type Dec, sum, toMoney, toUnit, ZERO } from "./money";
import { type Ctx, can, requirePermission } from "./permissions";
import { getRate, getWarehouse, resolveRate } from "./catalog";
import { consumeFifo, restoreConsumed } from "./inventory";
import { getPartyBalances, recordPaymentTx, reversePaymentTx } from "./payments";
import { audit, nextNumber, orgScope } from "./util";
import {
  currencySchema,
  dateSchema,
  moneySchema,
  optionalText,
  parse,
  qtySchema,
  rateSchema,
  uuidSchema,
} from "./validation";

const saleSchema = z.object({
  customerId: uuidSchema.optional().nullable(),
  warehouseId: uuidSchema,
  currency: currencySchema,
  exchangeRate: rateSchema("Kurs").optional().nullable(),
  items: z
    .array(
      z.object({
        productId: uuidSchema,
        quantity: qtySchema("Miqdor"),
        unitPrice: moneySchema("Narx"),
      }),
    )
    .min(1, "Kamida bitta tovar kiriting")
    .max(1000),
  discount: moneySchema("Chegirma").default("0"),
  paidAmount: moneySchema("To'langan summa").default("0"),
  cashAccountId: uuidSchema.optional().nullable(),
  dueDate: dateSchema.optional().nullable(),
  notes: optionalText(),
});
export type SaleInput = z.input<typeof saleSchema>;

/** Mijozning umumiy qarzi asosiy valyutada (oxirgi kurslar bo'yicha). */
async function customerDebtInBase(tx: Tx, ctx: Ctx, customerId: string): Promise<Dec> {
  const balances = await getPartyBalances(ctx, "customer", customerId, tx);
  let total = ZERO;
  for (const b of balances) {
    const r = await getRate(ctx, b.currency, undefined, tx);
    if (!r) throw new AppError("VALIDATION", `${b.currency} uchun kurs kiritilmagan (qarz limitini tekshirish uchun)`);
    total = total.plus(dec(b.balance).times(r));
  }
  return total;
}

/**
 * Sotuvni rasmiylashtiradi (bitta tranzaksiyada):
 *  - tovar FIFO bo'yicha ombordan chiqariladi va tannarx hisoblanadi;
 *  - to'langan qism kassaga tushadi;
 *  - qolgani mijoz qarziga yoziladi (qarz limiti tekshiriladi).
 * Biror qadam bajarilmasa — hech narsa o'zgarmaydi.
 */
export async function createSale(ctx: Ctx, input: SaleInput) {
  requirePermission(ctx, "sales.create");
  const data = parse(saleSchema, input);

  return db.transaction(async (tx) => {
    const wh = await getWarehouse(ctx, data.warehouseId, tx);
    if (!wh.active) throw invalid("Ombor faol emas");

    let customer: typeof customers.$inferSelect | null = null;
    if (data.customerId) {
      // Mijoz qatorini bloklaymiz: bir vaqtdagi nasiya sotuvlar limitdan oshib ketmasin
      const [c] = await tx.select().from(customers).where(orgScope(customers, ctx, data.customerId)).for("update");
      if (!c) throw notFound("Mijoz");
      if (!c.active) throw invalid("Mijoz faol emas");
      customer = c;
    }

    const rate = dec(await resolveRate(ctx, data.currency, data.exchangeRate, tx));

    // Tovarlar mavjudligini tekshirish
    const productIds = [...new Set(data.items.map((i) => i.productId))];
    const prods = await tx
      .select({ id: products.id, active: products.active, name: products.name })
      .from(products)
      .where(and(eq(products.orgId, ctx.orgId), inArray(products.id, productIds)));
    if (prods.length !== productIds.length) throw notFound("Tovar");
    const inactive = prods.find((p) => !p.active);
    if (inactive) throw invalid(`"${inactive.name}" sotuvdan olingan`);

    // Summalar
    const lineTotals = data.items.map((i) => dec(i.quantity).times(i.unitPrice).toDecimalPlaces(2));
    const subtotal = sum(lineTotals);
    const discount = dec(data.discount);
    if (discount.greaterThan(subtotal)) throw invalid("Chegirma umumiy summadan katta bo'lishi mumkin emas");
    const total = subtotal.minus(discount);
    const paid = dec(data.paidAmount);
    if (paid.greaterThan(total)) throw invalid("To'langan summa sotuv summasidan katta bo'lishi mumkin emas");
    const debt = total.minus(paid);

    if (debt.greaterThan(0) && !customer) throw invalid("Nasiyaga sotish uchun mijozni tanlang");
    if (paid.greaterThan(0)) {
      if (!data.cashAccountId) throw invalid("To'lov qabul qilinadigan kassani tanlang");
      const [acc] = await tx.select().from(cashAccounts).where(orgScope(cashAccounts, ctx, data.cashAccountId));
      if (!acc) throw notFound("Hisob");
      if (acc.currency !== data.currency) {
        throw invalid(`Kassa valyutasi (${acc.currency}) sotuv valyutasiga (${data.currency}) mos emas`);
      }
    }
    if (customer && debt.greaterThan(0) && customer.creditLimit !== null) {
      const current = await customerDebtInBase(tx, ctx, customer.id);
      const after = current.plus(debt.times(rate));
      if (after.greaterThan(customer.creditLimit)) {
        throw new AppError(
          "CREDIT_LIMIT",
          `Mijoz qarz limitidan oshadi: limit ${dec(customer.creditLimit).toFixed(2)} ${ctx.baseCurrency}, sotuvdan keyin qarz ${after.toFixed(2)} ${ctx.baseCurrency}`,
        );
      }
    }

    const number = await nextNumber(tx, ctx.orgId, "sale", "S");
    const [sale] = await tx
      .insert(sales)
      .values({
        orgId: ctx.orgId,
        number,
        customerId: customer?.id ?? null,
        warehouseId: wh.id,
        currency: data.currency,
        exchangeRate: toUnit(rate),
        subtotal: toMoney(subtotal),
        discount: toMoney(discount),
        total: toMoney(total),
        paidAmount: toMoney(paid),
        costTotal: "0",
        dueDate: data.dueDate ?? null,
        notes: data.notes,
        createdBy: ctx.userId,
      })
      .returning();

    // Chegirma qatorlarga taqsimlanadi — har bir tovarning haqiqiy sotuv narxi (foyda hisobi uchun)
    const lineDiscounts = allocate(discount, lineTotals);
    const lines = data.items.map((item, idx) => ({
      idx,
      item,
      lineTotal: lineTotals[idx]!,
      unitPriceBase: lineTotals[idx]!.minus(lineDiscounts[idx]!).times(rate).div(item.quantity),
    }));
    // Bloklash tartibi doim bir xil: tovar identifikatori bo'yicha
    const ordered = [...lines].sort((a, b) => a.item.productId.localeCompare(b.item.productId) || a.idx - b.idx);
    const costs = new Map<number, Dec>();
    for (const l of ordered) {
      const { costTotal } = await consumeFifo(tx, ctx, {
        productId: l.item.productId,
        warehouseId: wh.id,
        quantity: dec(l.item.quantity),
        type: "sale",
        refType: "sale",
        refId: sale!.id,
        unitPriceBase: l.unitPriceBase,
      });
      costs.set(l.idx, costTotal);
    }
    await tx.insert(saleItems).values(
      lines.map((l) => ({
        saleId: sale!.id,
        position: l.idx,
        productId: l.item.productId,
        quantity: l.item.quantity,
        unitPrice: l.item.unitPrice,
        lineTotal: toMoney(l.lineTotal),
        costTotal: toMoney(costs.get(l.idx)!),
      })),
    );
    const costTotal = sum([...costs.values()]);
    await tx.update(sales).set({ costTotal: toMoney(costTotal) }).where(eq(sales.id, sale!.id));

    if (customer && total.greaterThan(0)) {
      await tx.insert(partyLedger).values({
        orgId: ctx.orgId,
        partyType: "customer",
        partyId: customer.id,
        currency: data.currency,
        amount: toMoney(total),
        refType: "sale",
        refId: sale!.id,
        description: `Sotuv ${number}`,
      });
    }
    if (paid.greaterThan(0)) {
      if (customer) {
        await recordPaymentTx(
          tx,
          ctx,
          { kind: "customer_in", cashAccountId: data.cashAccountId!, amount: paid.toFixed(2), customerId: customer.id, note: `Sotuv ${number}` },
          { saleId: sale!.id },
        );
      } else {
        await recordPaymentTx(
          tx,
          ctx,
          { kind: "income", cashAccountId: data.cashAccountId!, amount: paid.toFixed(2), expenseCategory: "Sotuv", note: `Sotuv ${number}` },
          { saleId: sale!.id },
        );
      }
    }

    await audit(tx, ctx, "create", "sale", sale!.id, { number, total: total.toFixed(2), currency: data.currency });
    return { ...sale!, costTotal: toMoney(costTotal) };
  });
}

/**
 * Sotuvni bekor qiladi: tovar aynan o'sha partiyalarga qaytadi, qarz yozuvi
 * teskari yoziladi, sotuv paytida olingan pul kassadan qaytariladi.
 */
export async function cancelSale(ctx: Ctx, saleId: string, reason: string) {
  requirePermission(ctx, "sales.cancel");
  const why = String(reason ?? "").trim();
  if (!why) throw invalid("Bekor qilish sababini kiriting");
  return db.transaction(async (tx) => {
    const [sale] = await tx.select().from(sales).where(orgScope(sales, ctx, saleId)).for("update");
    if (!sale) throw notFound("Sotuv");
    if (sale.status !== "posted") throw invalidState("Sotuv allaqachon bekor qilingan");

    await restoreConsumed(tx, ctx, "sale", sale.id, "sale_cancel", "sale_cancel");

    const linked = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.orgId, ctx.orgId), eq(payments.saleId, sale.id), eq(payments.cancelled, false)));
    for (const p of linked) await reversePaymentTx(tx, ctx, p.id);

    if (sale.customerId && dec(sale.total).greaterThan(0)) {
      await tx.insert(partyLedger).values({
        orgId: ctx.orgId,
        partyType: "customer",
        partyId: sale.customerId,
        currency: sale.currency,
        amount: toMoney(dec(sale.total).negated()),
        refType: "sale_cancel",
        refId: sale.id,
        description: `Sotuv ${sale.number} bekor qilindi`,
      });
    }
    await tx
      .update(sales)
      .set({ status: "cancelled", cancelledAt: new Date(), cancelledBy: ctx.userId, cancelReason: why })
      .where(eq(sales.id, sale.id));
    await audit(tx, ctx, "cancel", "sale", sale.id, { number: sale.number, reason: why });
  });
}

export async function listSales(ctx: Ctx, opts: { from?: Date; to?: Date; customerId?: string; limit?: number } = {}) {
  const conds = [eq(sales.orgId, ctx.orgId)];
  if (opts.from) conds.push(gte(sales.createdAt, opts.from));
  if (opts.to) conds.push(lt(sales.createdAt, opts.to));
  if (opts.customerId) conds.push(eq(sales.customerId, opts.customerId));
  const showCost = can(ctx.role, "costs.view");
  const rows = await db
    .select({
      id: sales.id,
      number: sales.number,
      status: sales.status,
      currency: sales.currency,
      total: sales.total,
      paidAmount: sales.paidAmount,
      costTotal: sales.costTotal,
      exchangeRate: sales.exchangeRate,
      customerName: customers.name,
      warehouseName: warehouses.name,
      createdAt: sales.createdAt,
    })
    .from(sales)
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .innerJoin(warehouses, eq(warehouses.id, sales.warehouseId))
    .where(and(...conds))
    .orderBy(desc(sales.createdAt))
    .limit(Math.min(opts.limit ?? 200, 1000));
  return rows.map((r) => ({ ...r, costTotal: showCost ? r.costTotal : null }));
}

export async function getSale(ctx: Ctx, id: string) {
  const [s] = await db.select().from(sales).where(orgScope(sales, ctx, id));
  if (!s) throw notFound("Sotuv");
  const showCost = can(ctx.role, "costs.view");
  const items = await db
    .select({
      id: saleItems.id,
      productId: saleItems.productId,
      productName: products.name,
      sku: products.sku,
      unit: products.unit,
      quantity: saleItems.quantity,
      unitPrice: saleItems.unitPrice,
      lineTotal: saleItems.lineTotal,
      costTotal: saleItems.costTotal,
    })
    .from(saleItems)
    .innerJoin(products, eq(products.id, saleItems.productId))
    .where(eq(saleItems.saleId, id))
    .orderBy(asc(saleItems.position));
  const [customer] = s.customerId ? await db.select().from(customers).where(eq(customers.id, s.customerId)) : [];
  const [warehouse] = await db.select().from(warehouses).where(eq(warehouses.id, s.warehouseId));
  return {
    ...s,
    costTotal: showCost ? s.costTotal : null,
    customer: customer ?? null,
    warehouse: warehouse!,
    items: items.map((i) => ({ ...i, costTotal: showCost ? i.costTotal : null })),
  };
}
