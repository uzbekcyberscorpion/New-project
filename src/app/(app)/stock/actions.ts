"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, run } from "@/lib/action";
import { adjustStock, transferStock } from "@/server/inventory";

export async function stockDocAction(input: { mode: "adjust" | "transfer" } & Record<string, unknown>): Promise<ActionState> {
  return run(async (ctx) => {
    if (input.mode === "adjust") await adjustStock(ctx, input as never);
    else await transferStock(ctx, input as never);
    revalidatePath("/stock");
  }, input.mode === "adjust" ? "Inventarizatsiya saqlandi" : "Ko'chirish bajarildi");
}
