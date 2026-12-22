import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getSessionUser, SESSION_TTL_MS } from "@/server/auth";

export const SESSION_COOKIE = "sid";

/** Joriy foydalanuvchi (bitta so'rov davomida bir marta o'qiladi). */
export const getCurrentUser = cache(async () => {
  const store = await cookies();
  return getSessionUser(store.get(SESSION_COOKIE)?.value);
});

/** Foydalanuvchi kirmagan bo'lsa — kirish sahifasiga yo'naltiradi. */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/**
 * Cookie faqat HTTPS orqali yuborilsinmi. Internetda (Render va h.k.) proksi "x-forwarded-proto: https" beradi.
 * Ofisdagi mahalliy serverga oddiy http orqali kirilganda "secure" cookie umuman saqlanmaydi va kirish ishlamay qoladi,
 * shuning uchun so'rov sxemasiga qaraladi. COOKIE_SECURE=true majburan yoqadi.
 */
async function isSecureRequest() {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.NODE_ENV !== "production") return false;
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto) return proto === "https";
  const origin = h.get("origin");
  return origin ? origin.startsWith("https:") : true;
}

export async function setSessionCookie(token: string, expiresAt: Date) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: await isSecureRequest(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
