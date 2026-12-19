"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, run, str } from "@/lib/action";
import { createProduct, type ProductInput, updateProduct } from "@/server/catalog";

function productFrom(fd: FormData): ProductInput {
  return {
    sku: str(fd, "sku") ?? "",
    name: str(fd, "name") ?? "",
    unit: str(fd, "unit") ?? "dona",
    barcode: str(fd, "barcode") ?? null,
    retailPrice: str(fd, "retailPrice") ?? "0",
    wholesalePrice: str(fd, "wholesalePrice") ?? "0",
    minStock: str(fd, "minStock") ?? "0",
    active: fd.get("active") !== "off",
  };
}

export async function createProductAction(_p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await createProduct(ctx, productFrom(fd));
    revalidatePath("/products");
  }, "Tovar qo'shildi");
}

export async function updateProductAction(id: string, _p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await updateProduct(ctx, id, { ...productFrom(fd), active: fd.get("active") === "on" });
    revalidatePath("/products");
    revalidatePath(`/products/${id}`);
  });
}
