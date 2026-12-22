import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

declare global {
  // Next.js dev rejimida qayta yuklanganda ulanishlar ko'payib ketmasligi uchun
  var __pgPool: Pool | undefined;
}

function createPool() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    // "next build" paytida sahifalar faqat tahlil qilinadi, bazaga so'rov yuborilmaydi —
    // shuning uchun yig'ish bosqichida manzil bo'lmasa ham ulanmaydigan bo'sh pool yetarli.
    if (process.env.NEXT_PHASE === "phase-production-build") return new Pool({ max: 1 });
    throw new Error("DATABASE_URL o'rnatilmagan");
  }
  return new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 10) });
}

export const pool = globalThis.__pgPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalThis.__pgPool = pool;

export const db = drizzle(pool, { schema });
export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
/** Oddiy so'rov yoki tranzaksiya ichida ishlatiladigan ulanish. */
export type Executor = DB | Tx;
export { schema };
