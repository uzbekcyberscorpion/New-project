import "server-only";
import { unstable_rethrow } from "next/navigation";
import { AppError } from "@/server/errors";
import type { Ctx } from "@/server/permissions";
import { requireUser } from "./session";

export type ActionState = { ok: boolean; message?: string; error?: string; nonce?: number } | null;

/**
 * Server amalini xavfsiz bajaradi: foydalanuvchini tekshiradi, biznes xatolarini
 * foydalanuvchiga tushunarli xabarga aylantiradi, kutilmagan xatolarni yashiradi.
 */
export async function run(fn: (ctx: Ctx) => Promise<unknown>, successMessage = "Saqlandi"): Promise<ActionState> {
  const user = await requireUser();
  try {
    await fn(user.ctx);
    return { ok: true, message: successMessage, nonce: Date.now() };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AppError) return { ok: false, error: e.message, nonce: Date.now() };
    console.error("Kutilmagan xato:", e);
    return { ok: false, error: "Kutilmagan xato yuz berdi. Qayta urinib ko'ring.", nonce: Date.now() };
  }
}

/** FormData'dan matn qiymatini oladi (bo'sh bo'lsa — undefined). */
export function str(fd: FormData, key: string): string | undefined {
  const v = fd.get(key);
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t === "" ? undefined : t;
}
