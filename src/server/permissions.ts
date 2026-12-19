import { AppError } from "./errors";

export type Role = "owner" | "admin" | "accountant" | "warehouse" | "seller";

export const PERMISSIONS = [
  "catalog.manage", // tovar, ombor, mijoz, ta'minotchi, hisoblar
  "customers.manage",
  "shipments.manage",
  "shipments.receive",
  "stock.view",
  "stock.adjust",
  "sales.create",
  "sales.cancel",
  "payments.customer",
  "payments.manage", // ta'minotchiga to'lov, xarajat, o'tkazma, bekor qilish
  "rates.manage",
  "reports.view",
  "costs.view", // tannarx va foydani ko'rish
  "users.manage",
  "audit.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  admin: PERMISSIONS.filter((p) => p !== "users.manage"),
  accountant: [
    "stock.view",
    "customers.manage",
    "payments.customer",
    "payments.manage",
    "rates.manage",
    "reports.view",
    "costs.view",
    "sales.cancel",
  ],
  warehouse: ["stock.view", "stock.adjust", "shipments.receive", "catalog.manage"],
  seller: ["stock.view", "sales.create", "customers.manage", "payments.customer"],
};

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Egasi",
  admin: "Administrator",
  accountant: "Hisobchi",
  warehouse: "Omborchi",
  seller: "Sotuvchi",
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** Joriy foydalanuvchi konteksti: barcha xizmat funksiyalari shu bilan chaqiriladi. */
export interface Ctx {
  orgId: string;
  userId: string;
  role: Role;
  baseCurrency: string;
}

export function requirePermission(ctx: Ctx, permission: Permission) {
  if (!can(ctx.role, permission)) {
    throw new AppError("FORBIDDEN", "Bu amal uchun sizda ruxsat yo'q");
  }
}
