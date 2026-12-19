import { and, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { cashAccounts, payments, sales, shipmentItems, shipments, stockLots, suppliers } from "@/db/schema";
import { dec, type Dec, toMoney, ZERO } from "./money";
import { type Ctx, can, requirePermission } from "./permissions";
import { getRate } from "./catalog";
import { getStock } from "./inventory";
import { listCashBalances, listPartyBalances } from "./payments";

function startOfDay(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function startOfMonth(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Valyuta bo'yicha summalarni guruhlaydi: { USD: "100.00", UZS: "..." } */
function byCurrency(rows: { currency: string; amount: Dec }[]) {
  const m = new Map<string, Dec>();
  for (const r of rows) m.set(r.currency, (m.get(r.currency) ?? ZERO).plus(r.amount));
  return [...m.entries()]
    .filter(([, v]) => !v.isZero())
    .map(([currency, v]) => ({ currency, amount: toMoney(v) }));
}

/** Davr bo'yicha sotuv natijalari (asosiy valyutada). */
export async function salesSummary(ctx: Ctx, from: Date, to: Date) {
  const [r] = await db
    .select({
      count: sql<number>`count(*)::int`,
      revenue: sql<string>`coalesce(sum(${sales.total} * ${sales.exchangeRate}), 0)`,
      cost: sql<string>`coalesce(sum(${sales.costTotal}), 0)`,
    })
    .from(sales)
    .where(and(eq(sales.orgId, ctx.orgId), eq(sales.status, "posted"), gte(sales.createdAt, from), lt(sales.createdAt, to)));
  const revenue = dec(r?.revenue);
  const cost = dec(r?.cost);
  const showCost = can(ctx.role, "costs.view");
  return {
    count: r?.count ?? 0,
    revenue: toMoney(revenue),
    cost: showCost ? toMoney(cost) : null,
    grossProfit: showCost ? toMoney(revenue.minus(cost)) : null,
  };
}

/** Davr bo'yicha operatsion xarajatlar (partiyaga kiritilgan xarajatlar bundan mustasno). */
export async function expensesSummary(ctx: Ctx, from: Date, to: Date) {
  const rows = await db
    .select({
      currency: cashAccounts.currency,
      category: payments.expenseCategory,
      amount: sql<string>`sum(${payments.amount})`,
    })
    .from(payments)
    .innerJoin(cashAccounts, eq(cashAccounts.id, payments.cashAccountId))
    .where(
      and(
        eq(payments.orgId, ctx.orgId),
        eq(payments.kind, "expense"),
        eq(payments.cancelled, false),
        isNull(payments.shipmentId),
        gte(payments.createdAt, from),
        lt(payments.createdAt, to),
      ),
    )
    .groupBy(cashAccounts.currency, payments.expenseCategory);
  let totalBase = ZERO;
  const missingRates = new Set<string>();
  for (const r of rows) {
    const rate = await getRate(ctx, r.currency);
    if (!rate) missingRates.add(r.currency);
    else totalBase = totalBase.plus(dec(r.amount).times(rate));
  }
  return {
    byCategory: rows.map((r) => ({ category: r.category ?? "-", currency: r.currency, amount: toMoney(dec(r.amount)) })),
    totalBase: toMoney(totalBase),
    missingRates: [...missingRates],
  };
}

/** Rahbar paneli uchun barcha asosiy ko'rsatkichlar. */
export async function getDashboard(ctx: Ctx) {
  requirePermission(ctx, "reports.view");
  const now = new Date();
  const today = startOfDay(now);
  const month = startOfMonth(now);
  const tomorrow = new Date(today.getTime() + 24 * 3600 * 1000);
  const nextMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1);

  const [todaySales, monthSales, monthExpenses, cash, receivables, payables, lowStock, stockValueRow, inTransit] =
    await Promise.all([
      salesSummary(ctx, today, tomorrow),
      salesSummary(ctx, month, nextMonth),
      expensesSummary(ctx, month, nextMonth),
      listCashBalances(ctx),
      listPartyBalances(ctx, "customer"),
      listPartyBalances(ctx, "supplier"),
      getStock(ctx, { lowOnly: true }),
      db
        .select({ v: sql<string>`coalesce(sum(${stockLots.qtyRemaining} * ${stockLots.unitCost}), 0)` })
        .from(stockLots)
        .where(eq(stockLots.orgId, ctx.orgId)),
      db
        .select({
          id: shipments.id,
          number: shipments.number,
          status: shipments.status,
          currency: shipments.currency,
          expectedDate: shipments.expectedDate,
          supplierName: suppliers.name,
          goodsTotal: sql<string>`coalesce(sum(${shipmentItems.quantity} * ${shipmentItems.unitPrice}), 0)`,
        })
        .from(shipments)
        .innerJoin(suppliers, eq(suppliers.id, shipments.supplierId))
        .leftJoin(shipmentItems, eq(shipmentItems.shipmentId, shipments.id))
        .where(and(eq(shipments.orgId, ctx.orgId), inArray(shipments.status, ["ordered", "in_transit", "customs"])))
        .groupBy(shipments.id, suppliers.name)
        .orderBy(shipments.expectedDate),
    ]);

  const showCost = can(ctx.role, "costs.view");
  const monthProfit = monthSales.grossProfit !== null ? dec(monthSales.grossProfit).minus(monthExpenses.totalBase) : null;

  return {
    baseCurrency: ctx.baseCurrency,
    todaySales,
    monthSales,
    monthExpenses,
    monthNetProfit: monthProfit ? toMoney(monthProfit) : null,
    cash: cash.filter((c) => c.active),
    receivables: {
      totals: byCurrency(receivables.filter((r) => dec(r.balance).greaterThan(0)).map((r) => ({ currency: r.currency, amount: dec(r.balance) }))),
      top: receivables.filter((r) => dec(r.balance).greaterThan(0)).slice(0, 10),
    },
    payables: {
      totals: byCurrency(payables.filter((r) => dec(r.balance).greaterThan(0)).map((r) => ({ currency: r.currency, amount: dec(r.balance) }))),
      advances: byCurrency(payables.filter((r) => dec(r.balance).lessThan(0)).map((r) => ({ currency: r.currency, amount: dec(r.balance).negated() }))),
      top: payables.filter((r) => dec(r.balance).greaterThan(0)).slice(0, 10),
    },
    stockValue: showCost ? toMoney(dec(stockValueRow[0]?.v)) : null,
    lowStock: lowStock.slice(0, 20),
    lowStockCount: lowStock.length,
    inTransit: inTransit.map((s) => ({ ...s, goodsTotal: toMoney(dec(s.goodsTotal)) })),
  };
}

/** Kunlik sotuvlar grafigi uchun (oxirgi N kun). */
export async function dailySales(ctx: Ctx, days = 30) {
  requirePermission(ctx, "reports.view");
  const from = startOfDay(new Date(Date.now() - (days - 1) * 24 * 3600 * 1000));
  const rows = await db
    .select({
      day: sql<string>`to_char(${sales.createdAt} at time zone 'Asia/Tashkent', 'YYYY-MM-DD')`,
      revenue: sql<string>`sum(${sales.total} * ${sales.exchangeRate})`,
      cost: sql<string>`sum(${sales.costTotal})`,
    })
    .from(sales)
    .where(and(eq(sales.orgId, ctx.orgId), eq(sales.status, "posted"), gte(sales.createdAt, from)))
    .groupBy(sql`1`)
    .orderBy(desc(sql`1`));
  const showCost = can(ctx.role, "costs.view");
  return rows.map((r) => ({
    day: r.day,
    revenue: toMoney(dec(r.revenue)),
    profit: showCost ? toMoney(dec(r.revenue).minus(dec(r.cost))) : null,
  }));
}
