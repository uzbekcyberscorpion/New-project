"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, run, str } from "@/lib/action";
import { cancelPayment, recordPayment } from "@/server/payments";

export async function cashOpAction(kind: "expense" | "income" | "transfer", _p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    const base = { cashAccountId: str(fd, "cashAccountId") ?? "", amount: str(fd, "amount") ?? "", note: str(fd, "note") ?? null };
    if (kind === "transfer") {
      await recordPayment(ctx, { kind, ...base, toCashAccountId: str(fd, "toCashAccountId") ?? "", toAmount: str(fd, "toAmount") ?? null });
    } else {
      await recordPayment(ctx, { kind, ...base, expenseCategory: str(fd, "category") ?? "" });
    }
    revalidatePath("/cash");
    revalidatePath("/");
  });
}

export async function cancelPaymentAction(id: string, _p: ActionState, _fd: FormData) {
  return run(async (ctx) => {
    await cancelPayment(ctx, id);
    revalidatePath("/cash");
  }, "To'lov bekor qilindi");
}
