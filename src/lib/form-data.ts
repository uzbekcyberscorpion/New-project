import "server-only";
import { listProducts, listSuppliers, listWarehouses } from "@/server/catalog";
import type { Ctx } from "@/server/permissions";

/** Partiya va sotuv formalari uchun kerakli ro'yxatlar. */
export async function loadPickers(ctx: Ctx) {
  const [suppliers, warehouses, products] = await Promise.all([listSuppliers(ctx), listWarehouses(ctx), listProducts(ctx)]);
  return {
    suppliers: suppliers.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name, currency: s.currency })),
    warehouses: warehouses.filter((w) => w.active).map((w) => ({ id: w.id, name: w.name })),
    products: products.map((p) => ({ id: p.id, sku: p.sku, name: p.name, unit: p.unit, barcode: p.barcode, retailPrice: p.retailPrice, wholesalePrice: p.wholesalePrice })),
  };
}
