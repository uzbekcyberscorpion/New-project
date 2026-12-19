import "server-only";
import { cookies } from "next/headers";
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

export async function setSessionCookie(token: string, expiresAt: Date) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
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
