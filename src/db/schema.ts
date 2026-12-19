/**
 * Ma'lumotlar bazasi sxemasi.
 *
 * Asosiy tamoyillar:
 *  - Har bir biznes jadvalida `orgId` bor: har bir tashkilot (mijoz) ma'lumoti alohida.
 *  - Pul va miqdorlar `numeric` turida saqlanadi (kasr xatolari yo'q).
 *  - Ombor harakatlari (`stock_movements`) va hisob-kitob yozuvlari (`party_ledger`,
 *    `cash_ledger`) faqat qo'shiladi, o'zgartirilmaydi. Xato bekor qilish teskari yozuv bilan.
 *  - Tovar partiyalari (`stock_lots`) FIFO tannarx hisobi uchun ishlatiladi.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------- Umumiy turlar ----------

const money = (name: string) => numeric(name, { precision: 20, scale: 2 });
const qty = (name: string) => numeric(name, { precision: 18, scale: 3 });
const unitCost = (name: string) => numeric(name, { precision: 24, scale: 6 });
const rate = (name: string) => numeric(name, { precision: 20, scale: 6 });
const currency = (name: string) => text(name);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const roleEnum = pgEnum("role", ["owner", "admin", "accountant", "warehouse", "seller"]);

export const shipmentStatusEnum = pgEnum("shipment_status", [
  "draft", // tayyorlanmoqda
  "ordered", // buyurtma berildi
  "in_transit", // yo'lda
  "customs", // bojxonada
  "received", // omborga qabul qilindi (yakunlangan, o'zgarmaydi)
  "cancelled", // bekor qilindi
]);

export const allocationMethodEnum = pgEnum("allocation_method", ["by_value", "by_quantity"]);

export const shipmentCostTypeEnum = pgEnum("shipment_cost_type", [
  "freight", // transport
  "customs_duty", // bojxona to'lovi
  "vat", // QQS
  "broker", // broker xizmati
  "certification", // sertifikatlash
  "storage", // saqlash
  "other",
]);

export const movementTypeEnum = pgEnum("movement_type", [
  "receipt", // partiya qabul qilish
  "sale", // sotuv
  "sale_cancel", // sotuvni bekor qilish (tovar qaytadi)
  "adjustment_in", // inventarizatsiya: ortiqcha
  "adjustment_out", // inventarizatsiya: kamomad
  "transfer_out",
  "transfer_in",
]);

export const partyTypeEnum = pgEnum("party_type", ["customer", "supplier"]);

export const saleStatusEnum = pgEnum("sale_status", ["posted", "cancelled"]);

export const cashAccountTypeEnum = pgEnum("cash_account_type", ["cash", "card", "bank"]);

export const paymentKindEnum = pgEnum("payment_kind", [
  "customer_in", // mijozdan to'lov
  "supplier_out", // ta'minotchiga to'lov
  "expense", // xarajat
  "income", // boshqa kirim
  "transfer", // hisoblar orasida o'tkazma
]);

// ---------- Tashkilot va foydalanuvchilar ----------

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  baseCurrency: currency("base_currency").notNull().default("UZS"),
  createdAt: createdAt(),
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    fullName: text("full_name").notNull(),
    login: text("login").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: roleEnum("role").notNull(),
    active: boolean("active").notNull().default(true),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_login_uq").on(sql`lower(${t.login})`)],
);

export const sessions = pgTable(
  "sessions",
  {
    // Tokenning SHA-256 xeshi saqlanadi; tokenning o'zi faqat cookie'da.
    id: text("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    userId: uuid("user_id").references(() => users.id),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    data: jsonb("data"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_org_created_idx").on(t.orgId, t.createdAt)],
);

/** Hujjat raqamlari ketma-ketligi (masalan, S-000123). */
export const orgCounters = pgTable(
  "org_counters",
  {
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    key: text("key").notNull(),
    value: integer("value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.key] })],
);

// ---------- Ma'lumotnomalar ----------

export const exchangeRates = pgTable(
  "exchange_rates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    currency: currency("currency").notNull(),
    // 1 birlik valyuta = `rate` asosiy valyuta
    rate: rate("rate").notNull(),
    date: date("date").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("exchange_rates_uq").on(t.orgId, t.currency, t.date),
    check("exchange_rates_rate_pos", sql`${t.rate} > 0`),
  ],
);

export const warehouses = pgTable(
  "warehouses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    name: text("name").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("warehouses_name_uq").on(t.orgId, sql`lower(${t.name})`)],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    unit: text("unit").notNull().default("dona"),
    barcode: text("barcode"),
    // Tavsiya etilgan sotuv narxlari (asosiy valyutada)
    retailPrice: money("retail_price").notNull().default("0"),
    wholesalePrice: money("wholesale_price").notNull().default("0"),
    minStock: qty("min_stock").notNull().default("0"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("products_sku_uq").on(t.orgId, sql`lower(${t.sku})`),
    uniqueIndex("products_barcode_uq").on(t.orgId, t.barcode).where(sql`${t.barcode} is not null`),
    check("products_prices_nonneg", sql`${t.retailPrice} >= 0 and ${t.wholesalePrice} >= 0 and ${t.minStock} >= 0`),
  ],
);

export const suppliers = pgTable("suppliers", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  name: text("name").notNull(),
  country: text("country"),
  phone: text("phone"),
  currency: currency("currency").notNull(),
  notes: text("notes"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    name: text("name").notNull(),
    phone: text("phone"),
    notes: text("notes"),
    // Qarz limiti asosiy valyutada; null = limit yo'q
    creditLimit: money("credit_limit"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [check("customers_credit_nonneg", sql`${t.creditLimit} is null or ${t.creditLimit} >= 0`)],
);

export const cashAccounts = pgTable(
  "cash_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    name: text("name").notNull(),
    type: cashAccountTypeEnum("type").notNull(),
    currency: currency("currency").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("cash_accounts_name_uq").on(t.orgId, sql`lower(${t.name})`)],
);

// ---------- Xorijdan xarid: partiyalar ----------

export const shipments = pgTable(
  "shipments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    number: text("number").notNull(),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id),
    warehouseId: uuid("warehouse_id").notNull().references(() => warehouses.id),
    status: shipmentStatusEnum("status").notNull().default("draft"),
    // Tovar narxlari valyutasi va qabul qilingandagi kurs
    currency: currency("currency").notNull(),
    exchangeRate: rate("exchange_rate"),
    allocationMethod: allocationMethodEnum("allocation_method").notNull().default("by_value"),
    orderDate: date("order_date"),
    expectedDate: date("expected_date"),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    trackingInfo: text("tracking_info"),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("shipments_number_uq").on(t.orgId, t.number),
    index("shipments_org_status_idx").on(t.orgId, t.status),
  ],
);

export const shipmentItems = pgTable(
  "shipment_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    productId: uuid("product_id").notNull().references(() => products.id),
    quantity: qty("quantity").notNull(),
    // Bir birlik narxi, partiya valyutasida
    unitPrice: unitCost("unit_price").notNull(),
    // Qabul qilinganda hisoblanadi: bir birlikning to'liq tannarxi (asosiy valyutada)
    landedUnitCost: unitCost("landed_unit_cost"),
  },
  (t) => [
    index("shipment_items_shipment_idx").on(t.shipmentId),
    check("shipment_items_qty_pos", sql`${t.quantity} > 0`),
    check("shipment_items_price_nonneg", sql`${t.unitPrice} >= 0`),
  ],
);

export const shipmentCosts = pgTable(
  "shipment_costs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    type: shipmentCostTypeEnum("type").notNull(),
    description: text("description"),
    amount: money("amount").notNull(),
    currency: currency("currency").notNull(),
    // Kurs: qabul qilishda yakuniy kurs belgilanadi
    exchangeRate: rate("exchange_rate"),
    // Kimga to'lanadi (logistika kompaniyasi, broker ham ta'minotchi sifatida kiritiladi).
    // Ko'rsatilsa, qabul qilishda shu ta'minotchiga qarz yoziladi.
    // Bo'sh bo'lsa: xarajat alohida to'lov (payments.shipmentId) bilan to'lanadi.
    supplierId: uuid("supplier_id").references(() => suppliers.id),
  },
  (t) => [
    index("shipment_costs_shipment_idx").on(t.shipmentId),
    check("shipment_costs_amount_pos", sql`${t.amount} > 0`),
  ],
);

// ---------- Ombor ----------

/** Tovar partiyasi (lot): FIFO bo'yicha tannarx hisobi uchun. */
export const stockLots = pgTable(
  "stock_lots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    warehouseId: uuid("warehouse_id").notNull().references(() => warehouses.id),
    // Qaysi xorijiy partiyadan kelgan (foyda hisobi uchun)
    shipmentId: uuid("shipment_id").references(() => shipments.id),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    qtyIn: qty("qty_in").notNull(),
    qtyRemaining: qty("qty_remaining").notNull(),
    unitCost: unitCost("unit_cost").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_lots_fifo_idx").on(t.orgId, t.productId, t.warehouseId, t.receivedAt),
    check("stock_lots_qty_valid", sql`${t.qtyIn} > 0 and ${t.qtyRemaining} >= 0 and ${t.qtyRemaining} <= ${t.qtyIn}`),
    check("stock_lots_cost_nonneg", sql`${t.unitCost} >= 0`),
  ],
);

/** Ombor harakatlari jurnali. Faqat qo'shiladi. */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    warehouseId: uuid("warehouse_id").notNull().references(() => warehouses.id),
    lotId: uuid("lot_id").notNull().references(() => stockLots.id),
    type: movementTypeEnum("type").notNull(),
    // Musbat = kirim, manfiy = chiqim
    quantity: qty("quantity").notNull(),
    unitCost: unitCost("unit_cost").notNull(),
    // Sotuvda: bir birlik sotuv narxi asosiy valyutada (foyda hisobi uchun)
    unitPriceBase: unitCost("unit_price_base"),
    refType: text("ref_type").notNull(),
    refId: uuid("ref_id").notNull(),
    userId: uuid("user_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_movements_product_idx").on(t.orgId, t.productId, t.createdAt),
    index("stock_movements_ref_idx").on(t.refType, t.refId),
    index("stock_movements_lot_idx").on(t.lotId),
    check("stock_movements_qty_nonzero", sql`${t.quantity} <> 0`),
  ],
);

export const stockDocuments = pgTable("stock_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  number: text("number").notNull(),
  kind: text("kind").notNull(), // "adjustment" | "transfer"
  reason: text("reason"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
});

// ---------- Sotuv ----------

export const sales = pgTable(
  "sales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    number: text("number").notNull(),
    customerId: uuid("customer_id").references(() => customers.id),
    warehouseId: uuid("warehouse_id").notNull().references(() => warehouses.id),
    status: saleStatusEnum("status").notNull().default("posted"),
    currency: currency("currency").notNull(),
    exchangeRate: rate("exchange_rate").notNull(),
    subtotal: money("subtotal").notNull(),
    discount: money("discount").notNull().default("0"),
    total: money("total").notNull(),
    // Sotuv paytida to'langan summa (qolgani mijoz qarziga yoziladi)
    paidAmount: money("paid_amount").notNull().default("0"),
    // FIFO bo'yicha tannarx (asosiy valyutada)
    costTotal: money("cost_total").notNull(),
    dueDate: date("due_date"),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    cancelReason: text("cancel_reason"),
  },
  (t) => [
    uniqueIndex("sales_number_uq").on(t.orgId, t.number),
    index("sales_org_created_idx").on(t.orgId, t.createdAt),
    index("sales_customer_idx").on(t.customerId),
    check(
      "sales_amounts_valid",
      sql`${t.subtotal} >= 0 and ${t.discount} >= 0 and ${t.total} >= 0 and ${t.paidAmount} >= 0 and ${t.paidAmount} <= ${t.total}`,
    ),
  ],
);

export const saleItems = pgTable(
  "sale_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saleId: uuid("sale_id")
      .notNull()
      .references(() => sales.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    productId: uuid("product_id").notNull().references(() => products.id),
    quantity: qty("quantity").notNull(),
    unitPrice: money("unit_price").notNull(),
    lineTotal: money("line_total").notNull(),
    costTotal: money("cost_total").notNull(),
  },
  (t) => [
    index("sale_items_sale_idx").on(t.saleId),
    check("sale_items_qty_pos", sql`${t.quantity} > 0`),
    check("sale_items_price_nonneg", sql`${t.unitPrice} >= 0`),
  ],
);

// ---------- Pul va qarzlar ----------

/**
 * Mijoz va ta'minotchilar bilan hisob-kitob jurnali.
 *  - Mijoz uchun: musbat summa = mijoz bizga qarz (debitorlik).
 *  - Ta'minotchi uchun: musbat summa = biz ta'minotchiga qarzmiz (kreditorlik).
 * Qoldiq har bir valyuta bo'yicha alohida yuritiladi.
 */
export const partyLedger = pgTable(
  "party_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    partyType: partyTypeEnum("party_type").notNull(),
    partyId: uuid("party_id").notNull(),
    currency: currency("currency").notNull(),
    amount: money("amount").notNull(),
    refType: text("ref_type").notNull(),
    refId: uuid("ref_id").notNull(),
    description: text("description"),
    createdAt: createdAt(),
  },
  (t) => [
    index("party_ledger_party_idx").on(t.orgId, t.partyType, t.partyId),
    index("party_ledger_ref_idx").on(t.refType, t.refId),
    check("party_ledger_amount_nonzero", sql`${t.amount} <> 0`),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    number: text("number").notNull(),
    kind: paymentKindEnum("kind").notNull(),
    cashAccountId: uuid("cash_account_id").notNull().references(() => cashAccounts.id),
    // Hisobdan chiqqan/kirgan summa (hisob valyutasida)
    amount: money("amount").notNull(),
    // Kimga/kimdan
    partyType: partyTypeEnum("party_type"),
    partyId: uuid("party_id"),
    // Qarzdan qancha yopildi (taraf bilan hisob valyutasida). Masalan,
    // ta'minotchiga USD hisobdan to'lab, yuan qarzini yopish.
    settledCurrency: currency("settled_currency"),
    settledAmount: money("settled_amount"),
    // O'tkazma uchun: qabul qiluvchi hisob va unga tushgan summa
    toCashAccountId: uuid("to_cash_account_id").references(() => cashAccounts.id),
    toAmount: money("to_amount"),
    expenseCategory: text("expense_category"),
    saleId: uuid("sale_id").references(() => sales.id),
    shipmentId: uuid("shipment_id").references(() => shipments.id),
    note: text("note"),
    cancelled: boolean("cancelled").notNull().default(false),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("payments_number_uq").on(t.orgId, t.number),
    index("payments_org_created_idx").on(t.orgId, t.createdAt),
    check("payments_amount_pos", sql`${t.amount} > 0`),
    check("payments_settled_pos", sql`${t.settledAmount} is null or ${t.settledAmount} > 0`),
  ],
);

/** Kassa/bank harakatlari jurnali. Faqat qo'shiladi. Musbat = kirim. */
export const cashLedger = pgTable(
  "cash_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id),
    cashAccountId: uuid("cash_account_id").notNull().references(() => cashAccounts.id),
    amount: money("amount").notNull(),
    paymentId: uuid("payment_id").notNull().references(() => payments.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("cash_ledger_account_idx").on(t.cashAccountId),
    check("cash_ledger_amount_nonzero", sql`${t.amount} <> 0`),
  ],
);
