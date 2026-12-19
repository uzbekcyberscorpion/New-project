import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  partyLedger,
  payments,
  products,
  sales,
  shipmentCosts,
  shipmentItems,
  shipments,
  stockLots,
  stockMovements,
  suppliers,
  warehouses,
} from "@/db/schema";
import { invalidState, notFound } from "./errors";
import { allocate, dec, type Dec, sum, toMoney, toUnit, ZERO } from "./money";
import { type Ctx, can, requirePermission } from "./permissions";
import { getSupplier, getWarehouse, resolveRate } from "./catalog";
import { addLot } from "./inventory";
import { audit, nextNumber, orgScope } from "./util";
import {
  currencySchema,
  dateSchema,
  optionalText,
  parse,
  positiveMoneySchema,
  qtySchema,
  rateSchema,
  unitPriceSchema,
  uuidSchema,
} from "./validation";

export type ShipmentStatus = (typeof shipments.$inferSelect)["status"];
export type AllocationMethod = (typeof shipments.$inferSelect)["allocationMethod"];

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  draft: "Tayyorlanmoqda",
  ordered: "Buyurtma berildi",
  in_transit: "Yo'lda",
  customs: "Bojxonada",
  received: "Qabul qilindi",
  cancelled: "Bekor qilindi",
};

export const COST_TYPE_LABELS: Record<(typeof shipmentCosts.$inferSelect)["type"], string> = {
  freight: "Transport",
  customs_duty: "Bojxona to'lovi",
  vat: "QQS",
  broker: "Broker",
  certification: "Sertifikatlash",
  storage: "Saqlash",
  other: "Boshqa",
};

/** Hali yakunlanmagan (tahrirlash mumkin bo'lgan) holatlar */
const OPEN_STATUSES: ShipmentStatus[] = ["draft", "ordered", "in_transit", "customs"];

// ---------- Tannarx hisoblash (sof funksiya) ----------

export interface LandedInputItem {
  quantity: Dec;
  unitPrice: Dec; // partiya valyutasida
}

export interface LandedResult {
  goodsBase: Dec; // tovar qiymati asosiy valyutada
  allocatedCost: Dec; // taqsimlangan qo'shimcha xarajat
  landedUnitCost: Dec; // bir birlikning to'liq tannarxi
}

/**
 * Har bir tovarning to'liq tannarxini hisoblaydi:
 *   tannarx = (xarid narxi × kurs) + qo'shimcha xarajatlarning shu tovarga tushgan ulushi.
 * Qo'shimcha xarajatlar qiymat yoki miqdor bo'yicha taqsimlanadi; taqsimlangan
 * summalar yig'indisi aynan umumiy xarajatga teng (tiyin ham yo'qolmaydi).
 */
export function computeLandedCosts(
  items: LandedInputItem[],
  goodsRate: Dec,
  extraCostsBase: Dec,
  method: AllocationMethod,
): LandedResult[] {
  const goodsBase = items.map((i) => i.quantity.times(i.unitPrice).times(goodsRate));
  const weights = method === "by_quantity" ? items.map((i) => i.quantity) : goodsBase;
  const allocated = allocate(extraCostsBase, weights);
  return items.map((item, idx) => {
    const g = goodsBase[idx]!;
    const a = allocated[idx]!;
    return { goodsBase: g, allocatedCost: a, landedUnitCost: g.plus(a).div(item.quantity) };
  });
}

// ---------- Yaratish va tahrirlash ----------

const itemSchema = z.object({
  productId: uuidSchema,
  quantity: qtySchema("Miqdor"),
  unitPrice: unitPriceSchema("Narx"),
});

const costSchema = z.object({
  type: z.enum(["freight", "customs_duty", "vat", "broker", "certification", "storage", "other"], {
    error: "Xarajat turi noto'g'ri",
  }),
  description: optionalText(200),
  amount: positiveMoneySchema("Xarajat summasi"),
  currency: currencySchema,
  exchangeRate: rateSchema("Xarajat kursi").optional().nullable(),
  supplierId: uuidSchema.optional().nullable(),
});

const shipmentSchema = z.object({
  supplierId: uuidSchema,
  warehouseId: uuidSchema,
  currency: currencySchema,
  allocationMethod: z.enum(["by_value", "by_quantity"]).default("by_value"),
  orderDate: dateSchema.optional().nullable(),
  expectedDate: dateSchema.optional().nullable(),
  trackingInfo: optionalText(500),
  notes: optionalText(),
  items: z.array(itemSchema).min(1, "Kamida bitta tovar kiriting").max(2000),
  costs: z.array(costSchema).max(100).default([]),
});
export type ShipmentInput = z.input<typeof shipmentSchema>;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function validateRefs(tx: Tx, ctx: Ctx, data: z.output<typeof shipmentSchema>) {
  await getSupplier(ctx, data.supplierId, tx);
  await getWarehouse(ctx, data.warehouseId, tx);
  const productIds = [...new Set(data.items.map((i) => i.productId))];
  const found = await tx
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.orgId, ctx.orgId), inArray(products.id, productIds)));
  if (found.length !== productIds.length) throw notFound("Tovar");
  for (const c of data.costs) if (c.supplierId) await getSupplier(ctx, c.supplierId, tx);
}

async function writeLines(tx: Tx, shipmentId: string, data: z.output<typeof shipmentSchema>) {
  await tx.insert(shipmentItems).values(
    data.items.map((i, position) => ({ shipmentId, position, productId: i.productId, quantity: i.quantity, unitPrice: i.unitPrice })),
  );
  if (data.costs.length) {
    await tx.insert(shipmentCosts).values(
      data.costs.map((c, position) => ({
        shipmentId,
        position,
        type: c.type,
        description: c.description,
        amount: c.amount,
        currency: c.currency,
        exchangeRate: c.exchangeRate ?? null,
        supplierId: c.supplierId ?? null,
      })),
    );
  }
}

export async function createShipment(ctx: Ctx, input: ShipmentInput) {
  requirePermission(ctx, "shipments.manage");
  const data = parse(shipmentSchema, input);
  return db.transaction(async (tx) => {
    await validateRefs(tx, ctx, data);
    const number = await nextNumber(tx, ctx.orgId, "shipment", "P");
    const [s] = await tx
      .insert(shipments)
      .values({
        orgId: ctx.orgId,
        number,
        supplierId: data.supplierId,
        warehouseId: data.warehouseId,
        currency: data.currency,
        allocationMethod: data.allocationMethod,
        orderDate: data.orderDate ?? null,
        expectedDate: data.expectedDate ?? null,
        trackingInfo: data.trackingInfo,
        notes: data.notes,
        createdBy: ctx.userId,
      })
      .returning();
    await writeLines(tx, s!.id, data);
    await audit(tx, ctx, "create", "shipment", s!.id, { number });
    return s!;
  });
}

async function lockShipment(tx: Tx, ctx: Ctx, id: string) {
  const [s] = await tx.select().from(shipments).where(orgScope(shipments, ctx, id)).for("update");
  if (!s) throw notFound("Partiya");
  return s;
}

export async function updateShipment(ctx: Ctx, id: string, input: ShipmentInput) {
  requirePermission(ctx, "shipments.manage");
  const data = parse(shipmentSchema, input);
  return db.transaction(async (tx) => {
    const s = await lockShipment(tx, ctx, id);
    if (!OPEN_STATUSES.includes(s.status)) {
      throw invalidState("Qabul qilingan yoki bekor qilingan partiyani o'zgartirib bo'lmaydi");
    }
    await validateRefs(tx, ctx, data);
    await tx
      .update(shipments)
      .set({
        supplierId: data.supplierId,
        warehouseId: data.warehouseId,
        currency: data.currency,
        allocationMethod: data.allocationMethod,
        orderDate: data.orderDate ?? null,
        expectedDate: data.expectedDate ?? null,
        trackingInfo: data.trackingInfo,
        notes: data.notes,
      })
      .where(eq(shipments.id, id));
    await tx.delete(shipmentItems).where(eq(shipmentItems.shipmentId, id));
    await tx.delete(shipmentCosts).where(eq(shipmentCosts.shipmentId, id));
    await writeLines(tx, id, data);
    await audit(tx, ctx, "update", "shipment", id, data);
  });
}

const statusSchema = z.enum(["draft", "ordered", "in_transit", "customs", "cancelled"], {
  error: "Holat noto'g'ri",
});

/** Partiya holatini o'zgartiradi (qabul qilish — alohida `receiveShipment` orqali). */
export async function setShipmentStatus(ctx: Ctx, id: string, statusInput: string) {
  requirePermission(ctx, "shipments.manage");
  const status = parse(statusSchema, statusInput);
  return db.transaction(async (tx) => {
    const s = await lockShipment(tx, ctx, id);
    if (!OPEN_STATUSES.includes(s.status)) {
      throw invalidState("Qabul qilingan yoki bekor qilingan partiya holatini o'zgartirib bo'lmaydi");
    }
    await tx.update(shipments).set({ status }).where(eq(shipments.id, id));
    await audit(tx, ctx, "status", "shipment", id, { from: s.status, to: status });
  });
}

// ---------- Omborga qabul qilish ----------

const receiveSchema = z.object({
  exchangeRate: rateSchema("Kurs").optional().nullable(),
  costRates: z.record(z.string(), rateSchema("Xarajat kursi")).default({}),
});

/**
 * Partiyani omborga qabul qiladi:
 *  1. Kurslar yakuniy belgilanadi;
 *  2. Har bir tovarning to'liq tannarxi hisoblanadi;
 *  3. Omborda yangi partiyalar (lotlar) paydo bo'ladi;
 *  4. Ta'minotchi(lar)ga qarz yoziladi (oldindan to'lov bo'lsa — avans yopiladi).
 * Shundan keyin partiya o'zgarmaydi.
 */
export async function receiveShipment(ctx: Ctx, id: string, input: z.input<typeof receiveSchema> = {}) {
  requirePermission(ctx, "shipments.receive");
  const data = parse(receiveSchema, input);
  return db.transaction(async (tx) => {
    const s = await lockShipment(tx, ctx, id);
    if (!OPEN_STATUSES.includes(s.status)) throw invalidState("Bu partiya allaqachon qabul qilingan yoki bekor qilingan");
    const wh = await getWarehouse(ctx, s.warehouseId, tx);
    if (!wh.active) throw invalidState("Ombor faol emas");
    const items = await tx.select().from(shipmentItems).where(eq(shipmentItems.shipmentId, id)).orderBy(asc(shipmentItems.position));
    if (!items.length) throw invalidState("Partiyada tovar yo'q");
    const costs = await tx.select().from(shipmentCosts).where(eq(shipmentCosts.shipmentId, id)).orderBy(asc(shipmentCosts.position));

    const goodsRate = dec(await resolveRate(ctx, s.currency, data.exchangeRate ?? s.exchangeRate, tx));
    let extraBase = ZERO;
    const costRates = new Map<string, Dec>();
    for (const c of costs) {
      let r: string;
      if (c.currency === ctx.baseCurrency) r = "1";
      else if (data.costRates[c.id]) r = data.costRates[c.id]!;
      else if (c.exchangeRate) r = c.exchangeRate;
      else if (c.currency === s.currency) r = goodsRate.toFixed();
      else r = await resolveRate(ctx, c.currency, null, tx);
      costRates.set(c.id, dec(r));
      extraBase = extraBase.plus(dec(c.amount).times(r).toDecimalPlaces(2));
    }

    const landed = computeLandedCosts(
      items.map((i) => ({ quantity: dec(i.quantity), unitPrice: dec(i.unitPrice) })),
      goodsRate,
      extraBase,
      s.allocationMethod,
    );

    const receivedAt = new Date();
    for (const [idx, item] of items.entries()) {
      const l = landed[idx]!;
      await tx.update(shipmentItems).set({ landedUnitCost: toUnit(l.landedUnitCost) }).where(eq(shipmentItems.id, item.id));
      await addLot(tx, ctx, {
        productId: item.productId,
        warehouseId: s.warehouseId,
        shipmentId: s.id,
        quantity: dec(item.quantity),
        unitCost: l.landedUnitCost,
        receivedAt,
        type: "receipt",
        refType: "shipment",
        refId: s.id,
      });
    }
    for (const c of costs) {
      await tx.update(shipmentCosts).set({ exchangeRate: toUnit(costRates.get(c.id)!) }).where(eq(shipmentCosts.id, c.id));
    }

    // Ta'minotchiga qarz: tovar summasi partiya valyutasida
    const goodsTotal = sum(items.map((i) => dec(i.quantity).times(i.unitPrice))).toDecimalPlaces(2);
    if (goodsTotal.greaterThan(0)) {
      await tx.insert(partyLedger).values({
        orgId: ctx.orgId,
        partyType: "supplier",
        partyId: s.supplierId,
        currency: s.currency,
        amount: toMoney(goodsTotal),
        refType: "shipment",
        refId: s.id,
        description: `Partiya ${s.number}: tovar`,
      });
    }
    // Logistika/broker kabi xizmatlar uchun qarz
    for (const c of costs) {
      if (!c.supplierId) continue;
      await tx.insert(partyLedger).values({
        orgId: ctx.orgId,
        partyType: "supplier",
        partyId: c.supplierId,
        currency: c.currency,
        amount: c.amount,
        refType: "shipment",
        refId: s.id,
        description: `Partiya ${s.number}: ${COST_TYPE_LABELS[c.type]}`,
      });
    }

    await tx
      .update(shipments)
      .set({ status: "received", exchangeRate: toUnit(goodsRate), receivedAt })
      .where(eq(shipments.id, id));
    await audit(tx, ctx, "receive", "shipment", id, {
      number: s.number,
      exchangeRate: goodsRate.toFixed(),
      extraCostsBase: extraBase.toFixed(2),
    });
    return {
      landed: items.map((i, idx) => ({ productId: i.productId, landedUnitCost: toUnit(landed[idx]!.landedUnitCost) })),
    };
  });
}

// ---------- Ko'rish ----------

export async function listShipments(ctx: Ctx, opts: { status?: ShipmentStatus } = {}) {
  const conds = [eq(shipments.orgId, ctx.orgId)];
  if (opts.status) conds.push(eq(shipments.status, opts.status));
  const itemTotals = db
    .select({
      shipmentId: shipmentItems.shipmentId,
      goodsTotal: sql<string>`sum(${shipmentItems.quantity} * ${shipmentItems.unitPrice})`.as("goods_total"),
      lines: sql<number>`count(*)::int`.as("lines"),
    })
    .from(shipmentItems)
    .groupBy(shipmentItems.shipmentId)
    .as("it");
  return db
    .select({
      id: shipments.id,
      number: shipments.number,
      status: shipments.status,
      currency: shipments.currency,
      orderDate: shipments.orderDate,
      expectedDate: shipments.expectedDate,
      receivedAt: shipments.receivedAt,
      supplierName: suppliers.name,
      warehouseName: warehouses.name,
      goodsTotal: itemTotals.goodsTotal,
      lines: itemTotals.lines,
      createdAt: shipments.createdAt,
    })
    .from(shipments)
    .innerJoin(suppliers, eq(suppliers.id, shipments.supplierId))
    .innerJoin(warehouses, eq(warehouses.id, shipments.warehouseId))
    .leftJoin(itemTotals, eq(itemTotals.shipmentId, shipments.id))
    .where(and(...conds))
    .orderBy(desc(shipments.createdAt))
    .limit(500);
}

export async function getShipment(ctx: Ctx, id: string) {
  const [s] = await db.select().from(shipments).where(orgScope(shipments, ctx, id));
  if (!s) throw notFound("Partiya");
  const showCost = can(ctx.role, "costs.view");
  const [supplier, warehouse, items, costs, linkedPayments] = await Promise.all([
    getSupplier(ctx, s.supplierId),
    getWarehouse(ctx, s.warehouseId),
    db
      .select({
        id: shipmentItems.id,
        productId: shipmentItems.productId,
        productName: products.name,
        sku: products.sku,
        unit: products.unit,
        quantity: shipmentItems.quantity,
        unitPrice: shipmentItems.unitPrice,
        landedUnitCost: shipmentItems.landedUnitCost,
      })
      .from(shipmentItems)
      .innerJoin(products, eq(products.id, shipmentItems.productId))
      .where(eq(shipmentItems.shipmentId, id))
      .orderBy(asc(shipmentItems.position)),
    db
      .select({
        id: shipmentCosts.id,
        type: shipmentCosts.type,
        description: shipmentCosts.description,
        amount: shipmentCosts.amount,
        currency: shipmentCosts.currency,
        exchangeRate: shipmentCosts.exchangeRate,
        supplierId: shipmentCosts.supplierId,
        supplierName: suppliers.name,
      })
      .from(shipmentCosts)
      .leftJoin(suppliers, eq(suppliers.id, shipmentCosts.supplierId))
      .where(eq(shipmentCosts.shipmentId, id))
      .orderBy(asc(shipmentCosts.position)),
    db
      .select()
      .from(payments)
      .where(and(eq(payments.orgId, ctx.orgId), eq(payments.shipmentId, id)))
      .orderBy(desc(payments.createdAt)),
  ]);
  return {
    ...s,
    supplier,
    warehouse,
    items: items.map((i) => ({ ...i, landedUnitCost: showCost ? i.landedUnitCost : null })),
    costs,
    payments: linkedPayments,
  };
}

/**
 * Partiya bo'yicha natija: qancha sotildi, qancha tushum va foyda, omborda qancha qoldi.
 * Faqat amaldagi (bekor qilinmagan) sotuvlar hisobga olinadi.
 */
export async function getShipmentProfit(ctx: Ctx, id: string) {
  requirePermission(ctx, "costs.view");
  const [s] = await db.select({ id: shipments.id }).from(shipments).where(orgScope(shipments, ctx, id));
  if (!s) throw notFound("Partiya");
  const [soldRow] = await db
    .select({
      soldQty: sql<string>`coalesce(sum(-${stockMovements.quantity}), 0)`,
      revenue: sql<string>`coalesce(sum(-${stockMovements.quantity} * ${stockMovements.unitPriceBase}), 0)`,
      cost: sql<string>`coalesce(sum(-${stockMovements.quantity} * ${stockMovements.unitCost}), 0)`,
    })
    .from(stockMovements)
    .innerJoin(stockLots, eq(stockLots.id, stockMovements.lotId))
    .innerJoin(sales, and(eq(sales.id, stockMovements.refId), eq(stockMovements.refType, "sale")))
    .where(
      and(
        eq(stockMovements.orgId, ctx.orgId),
        eq(stockLots.shipmentId, id),
        eq(stockMovements.type, "sale"),
        eq(sales.status, "posted"),
      ),
    );
  const [left] = await db
    .select({
      qty: sql<string>`coalesce(sum(${stockLots.qtyRemaining}), 0)`,
      value: sql<string>`coalesce(sum(${stockLots.qtyRemaining} * ${stockLots.unitCost}), 0)`,
      qtyIn: sql<string>`coalesce(sum(${stockLots.qtyIn}) filter (where ${stockLots.id} in (select lot_id from stock_movements where type = 'receipt' and ref_id = ${id})), 0)`,
    })
    .from(stockLots)
    .where(and(eq(stockLots.orgId, ctx.orgId), eq(stockLots.shipmentId, id)));
  const revenue = dec(soldRow?.revenue);
  const cost = dec(soldRow?.cost);
  return {
    receivedQty: dec(left?.qtyIn).toFixed(),
    soldQty: dec(soldRow?.soldQty).toFixed(),
    revenue: toMoney(revenue),
    cost: toMoney(cost),
    profit: toMoney(revenue.minus(cost)),
    remainingQty: dec(left?.qty).toFixed(),
    remainingValue: toMoney(dec(left?.value)),
  };
}
