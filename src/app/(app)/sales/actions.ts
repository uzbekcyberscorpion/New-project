"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, run, str } from "@/lib/action";
import { cancelSale, createSale, type SaleInput } from "@/server/sales";

export async function createSaleAction(input: SaleInput): Promise<ActionState> {
  let id: string | null = null;
  const res = await run(async (ctx) => {
    id = (await createSale(ctx, input)).id;
    revalidatePath("/sales");
    revalidatePath("/");
  });
  if (res?.ok && id) redirect(`/sales/${id}`);
  return res;
}

export async function cancelSaleAction(id: string, _p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await cancelSale(ctx, id, str(fd, "reason") ?? "");
    revalidatePath(`/sales/${id}`);
    revalidatePath("/sales");
  }, "Sotuv bekor qilindi");
}
