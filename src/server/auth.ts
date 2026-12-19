import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cashAccounts, organizations, sessions, users, warehouses } from "@/db/schema";
import { AppError } from "./errors";
import type { Ctx, Role } from "./permissions";
import { requirePermission } from "./permissions";
import { audit } from "./util";
import { currencySchema, nameSchema, parse } from "./validation";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 kun
const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 15 * 60 * 1000;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64, SCRYPT_OPTS);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltB64, hashB64] = stored.split("$");
  if (algo !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length, SCRYPT_OPTS);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const passwordSchema = z
  .string({ error: "Parol kiritilmagan" })
  .min(8, "Parol kamida 8 ta belgidan iborat bo'lishi kerak")
  .max(200, "Parol juda uzun");

const loginSchema = z
  .string({ error: "Login kiritilmagan" })
  .trim()
  .toLowerCase()
  .min(3, "Login kamida 3 ta belgi")
  .max(50, "Login juda uzun")
  .regex(/^[a-z0-9._@+-]+$/, "Login faqat lotin harflari, raqamlar va . _ @ + - belgilaridan iborat bo'lishi kerak");

const registerSchema = z.object({
  orgName: nameSchema("Kompaniya nomi"),
  baseCurrency: currencySchema.default("UZS"),
  fullName: nameSchema("Ism"),
  login: loginSchema,
  password: passwordSchema,
});

/** Yangi tashkilot va uning egasini ro'yxatdan o'tkazadi. */
export async function registerOrganization(input: z.input<typeof registerSchema>) {
  const data = parse(registerSchema, input);
  const passwordHash = await hashPassword(data.password);
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.login}) = ${data.login}`);
    if (existing.length) throw new AppError("CONFLICT", "Bu login band");
    const [org] = await tx
      .insert(organizations)
      .values({ name: data.orgName, baseCurrency: data.baseCurrency })
      .returning();
    const [user] = await tx
      .insert(users)
      .values({ orgId: org!.id, fullName: data.fullName, login: data.login, passwordHash, role: "owner" })
      .returning();
    await tx.insert(warehouses).values({ orgId: org!.id, name: "Asosiy ombor" });
    await tx
      .insert(cashAccounts)
      .values({ orgId: org!.id, name: "Kassa", type: "cash", currency: data.baseCurrency });
    const ctx: Ctx = { orgId: org!.id, userId: user!.id, role: "owner", baseCurrency: data.baseCurrency };
    await audit(tx, ctx, "register", "organization", org!.id, { name: data.orgName });
    return { orgId: org!.id, userId: user!.id };
  });
}

const GENERIC_LOGIN_ERROR = "Login yoki parol noto'g'ri";

/** Kirish. Muvaffaqiyatli bo'lsa sessiya tokenini qaytaradi. */
export async function login(loginInput: string, password: string): Promise<{ token: string; expiresAt: Date }> {
  const loginName = String(loginInput ?? "").trim().toLowerCase();
  const [user] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.login}) = ${loginName}`);
  if (!user) {
    // Vaqt bo'yicha farqni yashirish uchun baribir xesh hisoblaymiz
    await verifyPassword(String(password ?? ""), "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(88));
    throw new AppError("UNAUTHORIZED", GENERIC_LOGIN_ERROR);
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError("LOCKED", "Ko'p marta noto'g'ri urinish. 15 daqiqadan so'ng qayta urinib ko'ring");
  }
  const ok = await verifyPassword(String(password ?? ""), user.passwordHash);
  if (!ok || !user.active) {
    const failed = user.failedLogins + 1;
    await db
      .update(users)
      .set({
        failedLogins: failed >= MAX_FAILED_LOGINS ? 0 : failed,
        lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MS) : null,
      })
      .where(eq(users.id, user.id));
    throw new AppError("UNAUTHORIZED", user.active ? GENERIC_LOGIN_ERROR : "Foydalanuvchi faol emas");
  }
  await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, user.id));
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({ id: hashToken(token), userId: user.id, expiresAt });
  // Eskirgan sessiyalarni tozalash
  await db.delete(sessions).where(and(eq(sessions.userId, user.id), lt(sessions.expiresAt, new Date())));
  return { token, expiresAt };
}

export async function logout(token: string) {
  await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
}

export interface SessionUser {
  ctx: Ctx;
  fullName: string;
  login: string;
  orgName: string;
}

/** Token bo'yicha joriy foydalanuvchini topadi (faol va muddati o'tmagan bo'lsa). */
export async function getSessionUser(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  const rows = await db
    .select({
      userId: users.id,
      orgId: users.orgId,
      role: users.role,
      active: users.active,
      fullName: users.fullName,
      login: users.login,
      orgName: organizations.name,
      baseCurrency: organizations.baseCurrency,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(organizations, eq(organizations.id, users.orgId))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, new Date())));
  const r = rows[0];
  if (!r || !r.active) return null;
  return {
    ctx: { orgId: r.orgId, userId: r.userId, role: r.role as Role, baseCurrency: r.baseCurrency },
    fullName: r.fullName,
    login: r.login,
    orgName: r.orgName,
  };
}

// ---------- Xodimlarni boshqarish ----------

const createUserSchema = z.object({
  fullName: nameSchema("Ism"),
  login: loginSchema,
  password: passwordSchema,
  role: z.enum(["admin", "accountant", "warehouse", "seller"], { error: "Lavozim noto'g'ri" }),
});

export async function createUser(ctx: Ctx, input: z.input<typeof createUserSchema>) {
  requirePermission(ctx, "users.manage");
  const data = parse(createUserSchema, input);
  const passwordHash = await hashPassword(data.password);
  return db.transaction(async (tx) => {
    const existing = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.login}) = ${data.login}`);
    if (existing.length) throw new AppError("CONFLICT", "Bu login band");
    const [u] = await tx
      .insert(users)
      .values({ orgId: ctx.orgId, fullName: data.fullName, login: data.login, passwordHash, role: data.role })
      .returning({ id: users.id });
    await audit(tx, ctx, "create", "user", u!.id, { login: data.login, role: data.role });
    return u!;
  });
}

export async function setUserActive(ctx: Ctx, userId: string, active: boolean) {
  requirePermission(ctx, "users.manage");
  if (userId === ctx.userId) throw new AppError("VALIDATION", "O'zingizni o'chira olmaysiz");
  return db.transaction(async (tx) => {
    const [u] = await tx
      .update(users)
      .set({ active })
      .where(and(eq(users.id, userId), eq(users.orgId, ctx.orgId), sql`${users.role} <> 'owner'`))
      .returning({ id: users.id });
    if (!u) throw new AppError("NOT_FOUND", "Foydalanuvchi topilmadi");
    if (!active) await tx.delete(sessions).where(eq(sessions.userId, userId));
    await audit(tx, ctx, active ? "activate" : "deactivate", "user", userId);
  });
}

export async function changePassword(ctx: Ctx, oldPassword: string, newPassword: string) {
  const pw = parse(passwordSchema, newPassword);
  const [u] = await db.select().from(users).where(eq(users.id, ctx.userId));
  if (!u || !(await verifyPassword(oldPassword, u.passwordHash))) {
    throw new AppError("VALIDATION", "Joriy parol noto'g'ri");
  }
  const passwordHash = await hashPassword(pw);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, ctx.userId));
    // Boshqa barcha qurilmalardagi sessiyalar yopiladi
    await tx.delete(sessions).where(eq(sessions.userId, ctx.userId));
    await audit(tx, ctx, "change_password", "user", ctx.userId);
  });
}

export async function listUsers(ctx: Ctx) {
  requirePermission(ctx, "users.manage");
  return db
    .select({ id: users.id, fullName: users.fullName, login: users.login, role: users.role, active: users.active })
    .from(users)
    .where(eq(users.orgId, ctx.orgId))
    .orderBy(users.createdAt);
}
