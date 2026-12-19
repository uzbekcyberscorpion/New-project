"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, run, str } from "@/lib/action";
import {
  createShipment,
  receiveShipment,
  setShipmentStatus,
  type ShipmentInput,
  updateShipment,
} from "@/server/shipments";

export async function saveShipmentAction(id: string | null, input: ShipmentInput): Promise<ActionState> {
  let newId: string | null = null;
  const res = await run(async (ctx) => {
    if (id) await updateShipment(ctx, id, input);
    else newId = (await createShipment(ctx, input)).id;
    revalidatePath("/shipments");
  });
  if (res?.ok) redirect(`/shipments/${id ?? newId}`);
  return res;
}

export async function setStatusAction(id: string, _p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    await setShipmentStatus(ctx, id, str(fd, "status") ?? "");
    revalidatePath(`/shipments/${id}`);
    revalidatePath("/shipments");
  }, "Holat o'zgartirildi");
}

export async function receiveAction(id: string, _p: ActionState, fd: FormData) {
  return run(async (ctx) => {
    const costRates: Record<string, string> = {};
    for (const [k, v] of fd.entries()) {
      if (k.startsWith("costRate_") && typeof v === "string" && v.trim()) costRates[k.slice(9)] = v.trim();
    }
    await receiveShipment(ctx, id, { exchangeRate: str(fd, "exchangeRate") ?? null, costRates });
    revalidatePath(`/shipments/${id}`);
    revalidatePath("/shipments");
    revalidatePath("/stock");
  }, "Partiya omborga qabul qilindi");
}
