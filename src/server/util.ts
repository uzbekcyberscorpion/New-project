import { and, eq, sql } from "drizzle-orm";
import type { Executor, Tx } from "@/db";
import { auditLog, orgCounters } from "@/db/schema";
import type { Ctx } from "./permissions";

/** Tashkilot ichida keyingi hujjat raqamini qaytaradi (bloklash bilan, takrorlanmaydi). */
export async function nextNumber(tx: Tx, orgId: string, key: string, prefix: string): Promise<string> {
  const rows = await tx
    .insert(orgCounters)
    .values({ orgId, key, value: 1 })
    .onConflictDoUpdate({
      target: [orgCounters.orgId, orgCounters.key],
      set: { value: sql`${orgCounters.value} + 1` },
    })
    .returning({ value: orgCounters.value });
  const value = rows[0]!.value;
  return `${prefix}-${String(value).padStart(6, "0")}`;
}

export async function audit(
  ex: Executor,
  ctx: Ctx,
  action: string,
  entity: string,
  entityId: string | null,
  data?: unknown,
) {
  await ex.insert(auditLog).values({
    orgId: ctx.orgId,
    userId: ctx.userId,
    action,
    entity,
    entityId,
    data: data === undefined ? null : (data as object),
  });
}

/** Tashkilotga tegishli yozuvni topadi; boshqa tashkilotniki bo'lsa — topilmadi. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

export function orgScope<T extends { orgId: unknown; id: unknown }>(table: T, ctx: Ctx, id: string) {
  // Noto'g'ri formatdagi identifikator — shunchaki "topilmadi"
  if (!isUuid(id)) return sql`false`;
  return and(eq(table.orgId as never, ctx.orgId), eq(table.id as never, id));
}
