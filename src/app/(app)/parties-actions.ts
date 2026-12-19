"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, run, str } from "@/lib/action";
import { createCustomer, createSupplier, updateCustomer, updateSupplier } from "@/server/catalog";
import { recordPayment } from "@/server/payments";
import type { Currency } from "@/server/validation";

const customerFrom = (fd: FormData) => ({
  name: str(fd, "name") ?? "",
  phone: str(fd, "phone") ?? null,
  notes: str(fd, "notes") ?? null,
  creditLimit: str(fd, "creditLimit") ?? null,
  active: fd.get("active") !== "off",
});

const supplierFrom = (fd: FormData) => ({
  name: str(fd, "name") ?? "",
  country: str(fd, "country") ?? null,
  phone: str(fd, "phone") ?? null,
  currency: (str(fd, "currency") ?? "USD") as Currency,
  notes: str(fd, "notes") ?? null,
  active: fd.get("active") !== "off",
});

export async function createCustomerAction(_p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await createCustomer(ctx, customerFrom(fd));
    revalidatePath("/customers");
  }, "Mijoz qo'shildi");
}

export async function updateCustomerAction(id: string, _p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await updateCustomer(ctx, id, { ...customerFrom(fd), active: fd.get("active") === "on" });
    revalidatePath(`/customers/${id}`);
  });
}

export async function createSupplierAction(_p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await createSupplier(ctx, supplierFrom(fd));
    revalidatePath("/suppliers");
  }, "Ta'minotchi qo'shildi");
}

export async function updateSupplierAction(id: string, _p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await updateSupplier(ctx, id, { ...supplierFrom(fd), active: fd.get("active") === "on" });
    revalidatePath(`/suppliers/${id}`);
  });
}

export async function partyPaymentAction(kind: "customer_in" | "supplier_out", partyId: string, _p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    const common = {
      cashAccountId: str(fd, "cashAccountId") ?? "",
      amount: str(fd, "amount") ?? "",
      settledCurrency: (str(fd, "settledCurrency") ?? null) as Currency | null,
      settledAmount: str(fd, "settledAmount") ?? null,
      note: str(fd, "note") ?? null,
    };
    if (kind === "customer_in") await recordPayment(ctx, { kind, customerId: partyId, ...common });
    else await recordPayment(ctx, { kind, supplierId: partyId, shipmentId: str(fd, "shipmentId") ?? null, ...common });
    revalidatePath(kind === "customer_in" ? `/customers/${partyId}` : `/suppliers/${partyId}`);
    revalidatePath("/");
  }, "To'lov saqlandi");
}
