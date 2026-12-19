import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "@/db";
import { products, stockDocuments, stockLots, stockMovements, warehouses } from "@/db/schema";
import { AppError, invalid } from "./errors";
import { dec, D, type Dec, toMoney, toQty, toUnit, ZERO } from "./money";
import { type Ctx, can, requirePermission } from "./permissions";
import { getProduct, getWarehouse } from "./catalog";
import { audit, nextNumber } from "./util";
import { optionalText, parse, qtySchema, uuidSchema, unitPriceSchema } from "./validation";

type MovementType = (typeof stockMovements.$inferInsert)["type"];

export interface LotPart {
  lotId: string;
  qty: Dec;
  unitCost: Dec;
  shipmentId: string | null;
  receivedAt: Date;
}

/** Yangi partiya (lot) yaratadi va kirim harakatini yozadi. */
export async function addLot(
  tx: Tx,
  ctx: Ctx,
  p: {
    productId: string;
    warehouseId: string;
    shipmentId?: string | null;
    quantity: Dec;
    unitCost: Dec;
    receivedAt?: Date;
    type: MovementType;
    refType: string;
    refId: string;
  },
) {
  if (!p.quantity.greaterThan(0)) throw invalid("Kirim miqdori musbat bo'lishi kerak");
  if (p.unitCost.isNegative()) throw invalid("Tannarx manfiy bo'lishi mumkin emas");
  const [lot] = await tx
    .insert(stockLots)
    .values({
      orgId: ctx.orgId,
      productId: p.productId,
      warehouseId: p.warehouseId,
      shipmentId: p.shipmentId ?? null,
      receivedAt: p.receivedAt ?? new Date(),
      qtyIn: toQty(p.quantity),
      qtyRemaining: toQty(p.quantity),
      unitCost: toUnit(p.unitCost),
    })
    .returning({ id: stockLots.id });
  await tx.insert(stockMovements).values({
    orgId: ctx.orgId,
    productId: p.productId,
    warehouseId: p.warehouseId,
    lotId: lot!.id,
    type: p.type,
    quantity: toQty(p.quantity),
    unitCost: toUnit(p.unitCost),
    refType: p.refType,
    refId: p.refId,
    userId: ctx.userId,
  });
  return lot!.id;
}

/**
 * FIFO bo'yicha ombordan tovar chiqaradi. Partiyalar `FOR UPDATE` bilan bloklanadi,
 * shuning uchun parallel sotuvlarda qoldiq manfiy bo'lmaydi.
 * Yetarli tovar bo'lmasa — INSUFFICIENT_STOCK xatosi (hech narsa o'zgarmaydi).
 */
export async function consumeFifo(
  tx: Tx,
  ctx: Ctx,
  p: {
    productId: string;
    warehouseId: string;
    quantity: Dec;
    type: MovementType;
    refType: string;
    refId: string;
    unitPriceBase?: Dec | null;
  },
): Promise<{ costTotal: Dec; parts: LotPart[] }> {
  if (!p.quantity.greaterThan(0)) throw invalid("Chiqim miqdori musbat bo'lishi kerak");
  const lots = await tx
    .select()
    .from(stockLots)
    .where(
      and(
        eq(stockLots.orgId, ctx.orgId),
        eq(stockLots.productId, p.productId),
        eq(stockLots.warehouseId, p.warehouseId),
        gt(stockLots.qtyRemaining, "0"),
      ),
    )
    .orderBy(asc(stockLots.receivedAt), asc(stockLots.createdAt), asc(stockLots.id))
    .for("update");

  const available = lots.reduce<Dec>((acc, l) => acc.plus(l.qtyRemaining), ZERO);
  if (available.lessThan(p.quantity)) {
    const [prod] = await tx.select({ name: products.name, unit: products.unit }).from(products).where(eq(products.id, p.productId));
    throw new AppError(
      "INSUFFICIENT_STOCK",
      `"${prod?.name ?? "Tovar"}" omborda yetarli emas: bor ${available.toFixed()} ${prod?.unit ?? ""}, kerak ${p.quantity.toFixed()}`.trim(),
    );
  }

  let need = p.quantity;
  let costTotal = ZERO;
  const parts: LotPart[] = [];
  for (const lot of lots) {
    if (need.isZero()) break;
    const take = D.min(need, dec(lot.qtyRemaining));
    need = need.minus(take);
    const unit = dec(lot.unitCost);
    costTotal = costTotal.plus(take.times(unit));
    parts.push({ lotId: lot.id, qty: take, unitCost: unit, shipmentId: lot.shipmentId, receivedAt: lot.receivedAt });
    await tx
      .update(stockLots)
      .set({ qtyRemaining: sql`${stockLots.qtyRemaining} - ${toQty(take)}` })
      .where(eq(stockLots.id, lot.id));
    await tx.insert(stockMovements).values({
      orgId: ctx.orgId,
      productId: p.productId,
      warehouseId: p.warehouseId,
      lotId: lot.id,
      type: p.type,
      quantity: toQty(take.negated()),
      unitCost: toUnit(unit),
      unitPriceBase: p.unitPriceBase ? toUnit(p.unitPriceBase) : null,
      refType: p.refType,
      refId: p.refId,
      userId: ctx.userId,
    });
  }
  return { costTotal, parts };
}

/**
 * Hujjat bo'yicha chiqib ketgan tovarlarni aynan o'sha partiyalarga qaytaradi
 * (masalan, sotuv bekor qilinganda). Tannarx o'zgarmaydi.
 */
export async function restoreConsumed(tx: Tx, ctx: Ctx, refType: string, refId: string, type: MovementType, newRefType: string) {
  const moves = await tx
    .select()
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.orgId, ctx.orgId),
        eq(stockMovements.refType, refType),
        eq(stockMovements.refId, refId),
        sql`${stockMovements.quantity} < 0`,
      ),
    )
    .orderBy(asc(stockMovements.lotId));
  for (const m of moves) {
    const back = dec(m.quantity).negated();
    await tx
      .update(stockLots)
      .set({ qtyRemaining: sql`${stockLots.qtyRemaining} + ${toQty(back)}` })
      .where(eq(stockLots.id, m.lotId));
    await tx.insert(stockMovements).values({
      orgId: ctx.orgId,
      productId: m.productId,
      warehouseId: m.warehouseId,
      lotId: m.lotId,
      type,
      quantity: toQty(back),
      unitCost: m.unitCost,
      refType: newRefType,
      refId,
      userId: ctx.userId,
    });
  }
}

/** Tovarning oxirgi ma'lum tannarxi (yangi kirim uchun standart qiymat). */
export async function lastUnitCost(tx: Tx | typeof db, ctx: Ctx, productId: string): Promise<Dec | null> {
  const [l] = await tx
    .select({ unitCost: stockLots.unitCost })
    .from(stockLots)
    .where(and(eq(stockLots.orgId, ctx.orgId), eq(stockLots.productId, productId)))
    .orderBy(desc(stockLots.receivedAt), desc(stockLots.createdAt))
    .limit(1);
  return l ? dec(l.unitCost) : null;
}

// ---------- Inventarizatsiya (sanoq natijasini kiritish) ----------

const adjustmentSchema = z.object({
  warehouseId: uuidSchema,
  reason: optionalText(500),
  lines: z
    .array(
      z.object({
        productId: uuidSchema,
        // Haqiqatda sanalgan miqdor
        countedQty: unitPriceSchema("Sanalgan miqdor"),
        // Ortiqcha chiqsa, tannarx (berilmasa — oxirgi tannarx)
        unitCost: unitPriceSchema("Tannarx").optional().nullable(),
      }),
    )
    .min(1, "Kamida bitta tovar kiriting")
    .max(1000),
});

export async function adjustStock(ctx: Ctx, input: z.input<typeof adjustmentSchema>) {
  requirePermission(ctx, "stock.adjust");
  const data = parse(adjustmentSchema, input);
  const ids = data.lines.map((l) => l.productId);
  if (new Set(ids).size !== ids.length) throw invalid("Bitta tovar ikki marta kiritilgan");
  const lines = [...data.lines].sort((a, b) => a.productId.localeCompare(b.productId));

  return db.transaction(async (tx) => {
    await getWarehouse(ctx, data.warehouseId, tx);
    const number = await nextNumber(tx, ctx.orgId, "adjustment", "INV");
    const [doc] = await tx
      .insert(stockDocuments)
      .values({ orgId: ctx.orgId, number, kind: "adjustment", reason: data.reason, createdBy: ctx.userId })
      .returning({ id: stockDocuments.id });
    const changes: { productId: string; before: string; after: string }[] = [];
    for (const line of lines) {
      await getProduct(ctx, line.productId, tx);
      // Avval partiyalarni bloklaymiz, keyin joriy qoldiqni o'qiymiz
      const locked = await tx
        .select({ qty: stockLots.qtyRemaining })
        .from(stockLots)
        .where(
          and(
            eq(stockLots.orgId, ctx.orgId),
            eq(stockLots.productId, line.productId),
            eq(stockLots.warehouseId, data.warehouseId),
            gt(stockLots.qtyRemaining, "0"),
          ),
        )
        .for("update");
      const current = locked.reduce<Dec>((a, l) => a.plus(l.qty), ZERO);
      const counted = dec(line.countedQty);
      const delta = counted.minus(current);
      if (delta.greaterThan(0)) {
        const cost = line.unitCost != null ? dec(line.unitCost) : await lastUnitCost(tx, ctx, line.productId);
        if (cost === null) throw invalid("Yangi tovar uchun tannarxni kiriting");
        await addLot(tx, ctx, {
          productId: line.productId,
          warehouseId: data.warehouseId,
          quantity: delta,
          unitCost: cost,
          type: "adjustment_in",
          refType: "adjustment",
          refId: doc!.id,
        });
      } else if (delta.lessThan(0)) {
        await consumeFifo(tx, ctx, {
          productId: line.productId,
          warehouseId: data.warehouseId,
          quantity: delta.negated(),
          type: "adjustment_out",
          refType: "adjustment",
          refId: doc!.id,
        });
      }
      changes.push({ productId: line.productId, before: current.toFixed(), after: counted.toFixed() });
    }
    await audit(tx, ctx, "adjust", "stock", doc!.id, { number, warehouseId: data.warehouseId, reason: data.reason, changes });
    return { id: doc!.id, number };
  });
}

// ---------- Omborlar orasida ko'chirish ----------

const transferSchema = z.object({
  fromWarehouseId: uuidSchema,
  toWarehouseId: uuidSchema,
  reason: optionalText(500),
  lines: z
    .array(z.object({ productId: uuidSchema, quantity: qtySchema("Miqdor") }))
    .min(1, "Kamida bitta tovar kiriting")
    .max(1000),
});

export async function transferStock(ctx: Ctx, input: z.input<typeof transferSchema>) {
  requirePermission(ctx, "stock.adjust");
  const data = parse(transferSchema, input);
  if (data.fromWarehouseId === data.toWarehouseId) throw invalid("Ombordan o'ziga ko'chirib bo'lmaydi");
  const lines = [...data.lines].sort((a, b) => a.productId.localeCompare(b.productId));

  return db.transaction(async (tx) => {
    await getWarehouse(ctx, data.fromWarehouseId, tx);
    const to = await getWarehouse(ctx, data.toWarehouseId, tx);
    if (!to.active) throw invalid("Qabul qiluvchi ombor faol emas");
    const number = await nextNumber(tx, ctx.orgId, "transfer", "TRF");
    const [doc] = await tx
      .insert(stockDocuments)
      .values({ orgId: ctx.orgId, number, kind: "transfer", reason: data.reason, createdBy: ctx.userId })
      .returning({ id: stockDocuments.id });
    for (const line of lines) {
      await getProduct(ctx, line.productId, tx);
      const { parts } = await consumeFifo(tx, ctx, {
        productId: line.productId,
        warehouseId: data.fromWarehouseId,
        quantity: dec(line.quantity),
        type: "transfer_out",
        refType: "transfer",
        refId: doc!.id,
      });
      // Tannarx, partiya va FIFO sanasi saqlanib qoladi
      for (const part of parts) {
        await addLot(tx, ctx, {
          productId: line.productId,
          warehouseId: data.toWarehouseId,
          shipmentId: part.shipmentId,
          quantity: part.qty,
          unitCost: part.unitCost,
          receivedAt: part.receivedAt,
          type: "transfer_in",
          refType: "transfer",
          refId: doc!.id,
        });
      }
    }
    await audit(tx, ctx, "transfer", "stock", doc!.id, data);
    return { id: doc!.id, number };
  });
}

// ---------- Qoldiqlar ----------

export interface StockRow {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  minStock: string;
  retailPrice: string;
  wholesalePrice: string;
  warehouseId: string | null;
  warehouseName: string | null;
  quantity: string;
  value: string | null; // tannarx bo'yicha qiymat (faqat ruxsati borlarga)
}

/** Tovar qoldiqlari (ombor bo'yicha). `warehouseId` berilmasa — barcha omborlar jami. */
export async function getStock(ctx: Ctx, opts: { warehouseId?: string; lowOnly?: boolean } = {}): Promise<StockRow[]> {
  requirePermission(ctx, "stock.view");
  const showCost = can(ctx.role, "costs.view");
  const lotConds = [eq(stockLots.orgId, ctx.orgId), gt(stockLots.qtyRemaining, "0")];
  if (opts.warehouseId) lotConds.push(eq(stockLots.warehouseId, opts.warehouseId));
  const agg = db
    .select({
      productId: stockLots.productId,
      qty: sql<string>`sum(${stockLots.qtyRemaining})`.as("qty"),
      value: sql<string>`sum(${stockLots.qtyRemaining} * ${stockLots.unitCost})`.as("value"),
    })
    .from(stockLots)
    .where(and(...lotConds))
    .groupBy(stockLots.productId)
    .as("agg");
  const rows = await db
    .select({
      productId: products.id,
      sku: products.sku,
      name: products.name,
      unit: products.unit,
      minStock: products.minStock,
      retailPrice: products.retailPrice,
      wholesalePrice: products.wholesalePrice,
      qty: agg.qty,
      value: agg.value,
    })
    .from(products)
    .leftJoin(agg, eq(agg.productId, products.id))
    .where(and(eq(products.orgId, ctx.orgId), eq(products.active, true)))
    .orderBy(asc(products.name));
  const wh = opts.warehouseId ? await getWarehouse(ctx, opts.warehouseId) : null;
  return rows
    .map((r) => ({
      productId: r.productId,
      sku: r.sku,
      name: r.name,
      unit: r.unit,
      minStock: r.minStock,
      retailPrice: r.retailPrice,
      wholesalePrice: r.wholesalePrice,
      warehouseId: wh?.id ?? null,
      warehouseName: wh?.name ?? null,
      quantity: toQty(dec(r.qty)),
      value: showCost ? toMoney(dec(r.value)) : null,
    }))
    .filter((r) => !opts.lowOnly || dec(r.quantity).lessThanOrEqualTo(r.minStock));
}

/** Bitta tovarning omborlar bo'yicha qoldig'i. */
export async function getProductStockByWarehouse(ctx: Ctx, productId: string) {
  requirePermission(ctx, "stock.view");
  return db
    .select({
      warehouseId: warehouses.id,
      warehouseName: warehouses.name,
      quantity: sql<string>`coalesce(sum(${stockLots.qtyRemaining}), 0)`,
    })
    .from(stockLots)
    .innerJoin(warehouses, eq(warehouses.id, stockLots.warehouseId))
    .where(and(eq(stockLots.orgId, ctx.orgId), eq(stockLots.productId, productId), gt(stockLots.qtyRemaining, "0")))
    .groupBy(warehouses.id, warehouses.name);
}

/** Tovar harakatlari tarixi. */
export async function getProductMovements(ctx: Ctx, productId: string, limit = 200) {
  requirePermission(ctx, "stock.view");
  const showCost = can(ctx.role, "costs.view");
  const rows = await db
    .select({
      id: stockMovements.id,
      type: stockMovements.type,
      quantity: stockMovements.quantity,
      unitCost: stockMovements.unitCost,
      refType: stockMovements.refType,
      refId: stockMovements.refId,
      warehouseName: warehouses.name,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(warehouses, eq(warehouses.id, stockMovements.warehouseId))
    .where(and(eq(stockMovements.orgId, ctx.orgId), eq(stockMovements.productId, productId)))
    .orderBy(desc(stockMovements.createdAt))
    .limit(limit);
  return rows.map((r) => ({ ...r, unitCost: showCost ? r.unitCost : null }));
}

/** Bir nechta tovarning berilgan ombordagi qoldig'i (sotuv formasida ko'rsatish uchun). */
export async function getAvailable(ctx: Ctx, warehouseId: string, productIds: string[]) {
  if (!productIds.length) return new Map<string, Dec>();
  const rows = await db
    .select({ productId: stockLots.productId, qty: sql<string>`sum(${stockLots.qtyRemaining})` })
    .from(stockLots)
    .where(
      and(
        eq(stockLots.orgId, ctx.orgId),
        eq(stockLots.warehouseId, warehouseId),
        inArray(stockLots.productId, productIds),
      ),
    )
    .groupBy(stockLots.productId);
  return new Map(rows.map((r) => [r.productId, dec(r.qty)]));
}

/** Barcha omborlar bo'yicha mavjud qoldiqlar: { omborId: { tovarId: miqdor } } */
export async function listAvailability(ctx: Ctx) {
  requirePermission(ctx, "stock.view");
  const rows = await db
    .select({
      warehouseId: stockLots.warehouseId,
      productId: stockLots.productId,
      qty: sql<string>`sum(${stockLots.qtyRemaining})`,
    })
    .from(stockLots)
    .where(and(eq(stockLots.orgId, ctx.orgId), gt(stockLots.qtyRemaining, "0")))
    .groupBy(stockLots.warehouseId, stockLots.productId);
  const out: Record<string, Record<string, string>> = {};
  for (const r of rows) (out[r.warehouseId] ??= {})[r.productId] = dec(r.qty).toFixed();
  return out;
}
