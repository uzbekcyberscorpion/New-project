import { and, asc, desc, eq, ilike, lte, or } from "drizzle-orm";
import { z } from "zod";
import { db, type Executor } from "@/db";
import { cashAccounts, customers, exchangeRates, products, suppliers, warehouses } from "@/db/schema";
import { AppError, notFound } from "./errors";
import { type Ctx, requirePermission } from "./permissions";
import { audit, orgScope } from "./util";
import {
  currencySchema,
  dateSchema,
  moneySchema,
  nameSchema,
  optionalText,
  parse,
  rateSchema,
  unitPriceSchema,
} from "./validation";

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}

async function uniqueGuard<T>(fn: () => Promise<T>, message: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("CONFLICT", message);
    throw e;
  }
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

// ---------- Tovarlar ----------

const productSchema = z.object({
  sku: nameSchema("Artikul").pipe(z.string().max(64, "Artikul juda uzun")),
  name: nameSchema("Tovar nomi"),
  unit: nameSchema("O'lchov birligi").pipe(z.string().max(20)).default("dona"),
  barcode: optionalText(64),
  retailPrice: moneySchema("Chakana narx").default("0"),
  wholesalePrice: moneySchema("Ulgurji narx").default("0"),
  minStock: unitPriceSchema("Minimal qoldiq").default("0"),
  active: z.boolean().default(true),
});
export type ProductInput = z.input<typeof productSchema>;

export async function createProduct(ctx: Ctx, input: ProductInput) {
  requirePermission(ctx, "catalog.manage");
  const data = parse(productSchema, input);
  return uniqueGuard(
    () =>
      db.transaction(async (tx) => {
        const [p] = await tx
          .insert(products)
          .values({ ...data, orgId: ctx.orgId })
          .returning();
        await audit(tx, ctx, "create", "product", p!.id, data);
        return p!;
      }),
    "Bu artikul yoki shtrix-kod bilan tovar allaqachon mavjud",
  );
}

export async function updateProduct(ctx: Ctx, id: string, input: ProductInput) {
  requirePermission(ctx, "catalog.manage");
  const data = parse(productSchema, input);
  return uniqueGuard(
    () =>
      db.transaction(async (tx) => {
        const [p] = await tx.update(products).set(data).where(orgScope(products, ctx, id)).returning();
        if (!p) throw notFound("Tovar");
        await audit(tx, ctx, "update", "product", id, data);
        return p;
      }),
    "Bu artikul yoki shtrix-kod bilan tovar allaqachon mavjud",
  );
}

export async function listProducts(ctx: Ctx, opts: { q?: string; includeInactive?: boolean } = {}) {
  const conds = [eq(products.orgId, ctx.orgId)];
  if (!opts.includeInactive) conds.push(eq(products.active, true));
  if (opts.q?.trim()) {
    const q = `%${escapeLike(opts.q.trim())}%`;
    conds.push(or(ilike(products.name, q), ilike(products.sku, q), ilike(products.barcode, q))!);
  }
  return db
    .select()
    .from(products)
    .where(and(...conds))
    .orderBy(asc(products.name))
    .limit(500);
}

export async function getProduct(ctx: Ctx, id: string, ex: Executor = db) {
  const [p] = await ex.select().from(products).where(orgScope(products, ctx, id));
  if (!p) throw notFound("Tovar");
  return p;
}

// ---------- Omborlar ----------

const warehouseSchema = z.object({ name: nameSchema("Ombor nomi"), active: z.boolean().default(true) });

export async function createWarehouse(ctx: Ctx, input: z.input<typeof warehouseSchema>) {
  requirePermission(ctx, "catalog.manage");
  const data = parse(warehouseSchema, input);
  return uniqueGuard(
    () =>
      db.transaction(async (tx) => {
        const [w] = await tx
          .insert(warehouses)
          .values({ ...data, orgId: ctx.orgId })
          .returning();
        await audit(tx, ctx, "create", "warehouse", w!.id, data);
        return w!;
      }),
    "Bunday nomli ombor mavjud",
  );
}

export async function listWarehouses(ctx: Ctx) {
  return db.select().from(warehouses).where(eq(warehouses.orgId, ctx.orgId)).orderBy(asc(warehouses.name));
}

export async function getWarehouse(ctx: Ctx, id: string, ex: Executor = db) {
  const [w] = await ex.select().from(warehouses).where(orgScope(warehouses, ctx, id));
  if (!w) throw notFound("Ombor");
  return w;
}

// ---------- Ta'minotchilar ----------

const supplierSchema = z.object({
  name: nameSchema("Ta'minotchi nomi"),
  country: optionalText(100),
  phone: optionalText(50),
  currency: currencySchema,
  notes: optionalText(),
  active: z.boolean().default(true),
});
export type SupplierInput = z.input<typeof supplierSchema>;

export async function createSupplier(ctx: Ctx, input: SupplierInput) {
  requirePermission(ctx, "catalog.manage");
  const data = parse(supplierSchema, input);
  return db.transaction(async (tx) => {
    const [s] = await tx
      .insert(suppliers)
      .values({ ...data, orgId: ctx.orgId })
      .returning();
    await audit(tx, ctx, "create", "supplier", s!.id, data);
    return s!;
  });
}

export async function updateSupplier(ctx: Ctx, id: string, input: SupplierInput) {
  requirePermission(ctx, "catalog.manage");
  const data = parse(supplierSchema, input);
  return db.transaction(async (tx) => {
    const [s] = await tx.update(suppliers).set(data).where(orgScope(suppliers, ctx, id)).returning();
    if (!s) throw notFound("Ta'minotchi");
    await audit(tx, ctx, "update", "supplier", id, data);
    return s;
  });
}

export async function listSuppliers(ctx: Ctx) {
  return db.select().from(suppliers).where(eq(suppliers.orgId, ctx.orgId)).orderBy(asc(suppliers.name));
}

export async function getSupplier(ctx: Ctx, id: string, ex: Executor = db) {
  const [s] = await ex.select().from(suppliers).where(orgScope(suppliers, ctx, id));
  if (!s) throw notFound("Ta'minotchi");
  return s;
}

// ---------- Mijozlar ----------

const customerSchema = z.object({
  name: nameSchema("Mijoz nomi"),
  phone: optionalText(50),
  notes: optionalText(),
  creditLimit: moneySchema("Qarz limiti").optional().nullable(),
  active: z.boolean().default(true),
});
export type CustomerInput = z.input<typeof customerSchema>;

export async function createCustomer(ctx: Ctx, input: CustomerInput) {
  requirePermission(ctx, "customers.manage");
  const data = parse(customerSchema, input);
  return db.transaction(async (tx) => {
    const [c] = await tx
      .insert(customers)
      .values({ ...data, creditLimit: data.creditLimit ?? null, orgId: ctx.orgId })
      .returning();
    await audit(tx, ctx, "create", "customer", c!.id, data);
    return c!;
  });
}

export async function updateCustomer(ctx: Ctx, id: string, input: CustomerInput) {
  requirePermission(ctx, "customers.manage");
  const data = parse(customerSchema, input);
  return db.transaction(async (tx) => {
    const [c] = await tx
      .update(customers)
      .set({ ...data, creditLimit: data.creditLimit ?? null })
      .where(orgScope(customers, ctx, id))
      .returning();
    if (!c) throw notFound("Mijoz");
    await audit(tx, ctx, "update", "customer", id, data);
    return c;
  });
}

export async function listCustomers(ctx: Ctx, opts: { q?: string } = {}) {
  const conds = [eq(customers.orgId, ctx.orgId)];
  if (opts.q?.trim()) {
    const q = `%${escapeLike(opts.q.trim())}%`;
    conds.push(or(ilike(customers.name, q), ilike(customers.phone, q))!);
  }
  return db
    .select()
    .from(customers)
    .where(and(...conds))
    .orderBy(asc(customers.name))
    .limit(500);
}

export async function getCustomer(ctx: Ctx, id: string, ex: Executor = db) {
  const [c] = await ex.select().from(customers).where(orgScope(customers, ctx, id));
  if (!c) throw notFound("Mijoz");
  return c;
}

// ---------- Kassalar / hisoblar ----------

const cashAccountSchema = z.object({
  name: nameSchema("Hisob nomi"),
  type: z.enum(["cash", "card", "bank"], { error: "Hisob turi noto'g'ri" }),
  currency: currencySchema,
  active: z.boolean().default(true),
});

export async function createCashAccount(ctx: Ctx, input: z.input<typeof cashAccountSchema>) {
  requirePermission(ctx, "catalog.manage");
  const data = parse(cashAccountSchema, input);
  return uniqueGuard(
    () =>
      db.transaction(async (tx) => {
        const [a] = await tx
          .insert(cashAccounts)
          .values({ ...data, orgId: ctx.orgId })
          .returning();
        await audit(tx, ctx, "create", "cash_account", a!.id, data);
        return a!;
      }),
    "Bunday nomli hisob mavjud",
  );
}

export async function listCashAccounts(ctx: Ctx) {
  return db.select().from(cashAccounts).where(eq(cashAccounts.orgId, ctx.orgId)).orderBy(asc(cashAccounts.name));
}

export async function getCashAccount(ctx: Ctx, id: string, ex: Executor = db) {
  const [a] = await ex.select().from(cashAccounts).where(orgScope(cashAccounts, ctx, id));
  if (!a) throw notFound("Hisob");
  return a;
}

// ---------- Valyuta kurslari ----------

const rateInputSchema = z.object({
  currency: currencySchema,
  rate: rateSchema("Kurs"),
  date: dateSchema,
});

/** Kunlik kursni o'rnatadi (shu kun uchun mavjud bo'lsa — yangilaydi). */
export async function setExchangeRate(ctx: Ctx, input: z.input<typeof rateInputSchema>) {
  requirePermission(ctx, "rates.manage");
  const data = parse(rateInputSchema, input);
  if (data.currency === ctx.baseCurrency) {
    throw new AppError("VALIDATION", "Asosiy valyuta uchun kurs kerak emas");
  }
  return db.transaction(async (tx) => {
    const [r] = await tx
      .insert(exchangeRates)
      .values({ orgId: ctx.orgId, ...data })
      .onConflictDoUpdate({
        target: [exchangeRates.orgId, exchangeRates.currency, exchangeRates.date],
        set: { rate: data.rate },
      })
      .returning();
    await audit(tx, ctx, "set", "exchange_rate", r!.id, data);
    return r!;
  });
}

/** Berilgan sanagacha bo'lgan eng so'nggi kurs. Asosiy valyuta uchun 1. */
export async function getRate(ctx: Ctx, currency: string, onDate?: string, ex: Executor = db): Promise<string | null> {
  if (currency === ctx.baseCurrency) return "1";
  const day = onDate ?? new Date().toISOString().slice(0, 10);
  const [r] = await ex
    .select({ rate: exchangeRates.rate })
    .from(exchangeRates)
    .where(
      and(eq(exchangeRates.orgId, ctx.orgId), eq(exchangeRates.currency, currency), lte(exchangeRates.date, day)),
    )
    .orderBy(desc(exchangeRates.date))
    .limit(1);
  return r?.rate ?? null;
}

export async function listLatestRates(ctx: Ctx) {
  return db
    .selectDistinctOn([exchangeRates.currency], {
      currency: exchangeRates.currency,
      rate: exchangeRates.rate,
      date: exchangeRates.date,
    })
    .from(exchangeRates)
    .where(eq(exchangeRates.orgId, ctx.orgId))
    .orderBy(exchangeRates.currency, desc(exchangeRates.date));
}

/** Kursni aniqlaydi: aniq berilgan bo'lsa — o'sha, aks holda bazadagi oxirgi kurs. */
export async function resolveRate(ctx: Ctx, currency: string, explicit: string | null | undefined, ex: Executor = db) {
  if (currency === ctx.baseCurrency) return "1";
  if (explicit) return explicit;
  const r = await getRate(ctx, currency, undefined, ex);
  if (!r) throw new AppError("VALIDATION", `${currency} uchun kurs kiritilmagan`);
  return r;
}
