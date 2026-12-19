import { eq } from "drizzle-orm";
import { db } from "@/db";
import { cashAccounts, organizations, users, warehouses } from "@/db/schema";
import { registerOrganization } from "@/server/auth";
import type { Ctx, Role } from "@/server/permissions";
import { createCustomer, createProduct, createSupplier, setExchangeRate } from "@/server/catalog";
import { recordPayment } from "@/server/payments";
import { createShipment, receiveShipment } from "@/server/shipments";
import { hashPassword } from "@/server/auth";
import type { Currency } from "@/server/validation";

let counter = 0;
const uniq = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export interface Org {
  ctx: Ctx;
  warehouseId: string;
  cashId: string;
  as: (role: Role) => Promise<Ctx>;
}

export async function newOrg(baseCurrency: Currency = "UZS"): Promise<Org> {
  const { orgId, userId } = await registerOrganization({
    orgName: `Test ${uniq()}`,
    baseCurrency,
    fullName: "Ega",
    login: `owner_${uniq()}`,
    password: "password123",
  });
  const ctx: Ctx = { orgId, userId, role: "owner", baseCurrency };
  const [wh] = await db.select().from(warehouses).where(eq(warehouses.orgId, orgId));
  const [cash] = await db.select().from(cashAccounts).where(eq(cashAccounts.orgId, orgId));
  const pw = await hashPassword("password123");
  return {
    ctx,
    warehouseId: wh!.id,
    cashId: cash!.id,
    as: async (role: Role) => {
      const [u] = await db
        .insert(users)
        .values({ orgId, fullName: role, login: `${role}_${uniq()}`, passwordHash: pw, role })
        .returning();
      return { orgId, userId: u!.id, role, baseCurrency };
    },
  };
}

export async function product(ctx: Ctx, name = "Tovar", extra: Record<string, unknown> = {}) {
  return createProduct(ctx, { sku: `SKU-${uniq()}`, name, retailPrice: "0", wholesalePrice: "0", ...extra });
}

export async function supplier(ctx: Ctx, currency: Currency = "USD") {
  return createSupplier(ctx, { name: `Supplier ${uniq()}`, currency, country: "Xitoy" });
}

export async function customer(ctx: Ctx, creditLimit?: string | null) {
  return createCustomer(ctx, { name: `Mijoz ${uniq()}`, phone: "+998901234567", creditLimit: creditLimit ?? null });
}

/** Tovarni tez kiritish: USD da partiya, berilgan kurs bilan qabul qilinadi. */
export async function stockIn(
  org: Org,
  lines: { productId: string; quantity: string; unitPrice: string }[],
  opts: { rate?: string; currency?: Currency; warehouseId?: string; costs?: Parameters<typeof createShipment>[1]["costs"] } = {},
) {
  const sup = await supplier(org.ctx, opts.currency ?? "USD");
  const sh = await createShipment(org.ctx, {
    supplierId: sup.id,
    warehouseId: opts.warehouseId ?? org.warehouseId,
    currency: opts.currency ?? "USD",
    items: lines,
    costs: opts.costs ?? [],
  });
  const res = await receiveShipment(org.ctx, sh.id, { exchangeRate: opts.rate ?? "12000" });
  return { shipment: sh, supplier: sup, ...res };
}

export async function fundCash(org: Org, amount: string, cashAccountId = org.cashId) {
  return recordPayment(org.ctx, { kind: "income", cashAccountId, amount, expenseCategory: "Boshlang'ich qoldiq" });
}

export async function rate(org: Org, currency: Currency, r: string) {
  return setExchangeRate(org.ctx, { currency, rate: r, date: new Date().toISOString().slice(0, 10) });
}

export { db, organizations };
