"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, run, str } from "@/lib/action";
import { changePassword, createUser, setUserActive } from "@/server/auth";
import { createCashAccount, createWarehouse, setExchangeRate } from "@/server/catalog";
import type { Currency } from "@/server/validation";

export async function addWarehouseAction(_p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await createWarehouse(ctx, { name: str(fd, "name") ?? "" });
    revalidatePath("/settings");
  }, "Ombor qo'shildi");
}

export async function addCashAccountAction(_p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await createCashAccount(ctx, {
      name: str(fd, "name") ?? "",
      type: (str(fd, "type") ?? "cash") as "cash",
      currency: (str(fd, "currency") ?? "UZS") as Currency,
    });
    revalidatePath("/settings");
  }, "Hisob qo'shildi");
}

export async function setRateAction(_p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await setExchangeRate(ctx, { currency: (str(fd, "currency") ?? "") as Currency, rate: str(fd, "rate") ?? "", date: str(fd, "date") ?? "" });
    revalidatePath("/settings");
  }, "Kurs saqlandi");
}

export async function addUserAction(_p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await createUser(ctx, {
      fullName: str(fd, "fullName") ?? "",
      login: str(fd, "login") ?? "",
      password: String(fd.get("password") ?? ""),
      role: (str(fd, "role") ?? "seller") as "seller",
    });
    revalidatePath("/settings");
  }, "Xodim qo'shildi");
}

export async function toggleUserAction(id: string, active: boolean, _p: ActionState, _fd: FormData) {
  return run(async (ctx) => {
    await setUserActive(ctx, id, active);
    revalidatePath("/settings");
  });
}

export async function changePasswordAction(_p: ActionState, fd: FormData) {
  const next = String(fd.get("newPassword") ?? "");
  if (next !== String(fd.get("newPassword2") ?? "")) return { ok: false, error: "Yangi parollar mos emas" };
  return run(async (ctx) => {
    await changePassword(ctx, String(fd.get("oldPassword") ?? ""), next);
  }, "Parol o'zgartirildi. Qaytadan kiring.");
}
