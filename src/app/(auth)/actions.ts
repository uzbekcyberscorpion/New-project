"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import type { ActionState } from "@/lib/action";
import { str } from "@/lib/action";
import { clearSessionCookie, SESSION_COOKIE, setSessionCookie } from "@/lib/session";
import { login, logout, registerOrganization } from "@/server/auth";
import { AppError } from "@/server/errors";

// Oddiy himoya: bitta IP dan juda ko'p kirish urinishlarini cheklash (jarayon xotirasida)
const attempts = new Map<string, { count: number; resetAt: number }>();
async function rateLimit(key: string, limit = 20, windowMs = 10 * 60 * 1000) {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  const k = `${key}:${ip}`;
  const now = Date.now();
  const e = attempts.get(k);
  if (!e || e.resetAt < now) {
    attempts.set(k, { count: 1, resetAt: now + windowMs });
    return;
  }
  e.count++;
  if (e.count > limit) throw new AppError("LOCKED", "Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring");
}

export async function loginAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await rateLimit("login");
    const { token, expiresAt } = await login(str(fd, "login") ?? "", String(fd.get("password") ?? ""));
    await setSessionCookie(token, expiresAt);
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Kutilmagan xato yuz berdi" };
  }
  redirect("/");
}

export async function registerAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await rateLimit("register", 5, 60 * 60 * 1000);
    const password = String(fd.get("password") ?? "");
    if (password !== String(fd.get("password2") ?? "")) return { ok: false, error: "Parollar mos emas" };
    const loginName = str(fd, "login") ?? "";
    await registerOrganization({
      orgName: str(fd, "orgName") ?? "",
      baseCurrency: (str(fd, "baseCurrency") ?? "UZS") as "UZS",
      fullName: str(fd, "fullName") ?? "",
      login: loginName,
      password,
    });
    const { token, expiresAt } = await login(loginName, password);
    await setSessionCookie(token, expiresAt);
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Kutilmagan xato yuz berdi" };
  }
  redirect("/");
}

export async function logoutAction() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await logout(token);
  await clearSessionCookie();
  redirect("/login");
}
