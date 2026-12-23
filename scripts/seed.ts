/**
 * Demo ma'lumotlar: ko'rsatish, o'rgatish va reklama rasmlari uchun.
 * Haqiqiy biznes qoidalari (FIFO, tannarx, qarz, kassa) orqali yoziladi — to'g'ridan-to'g'ri jadvalga emas.
 *
 *   npm run db:seed                       # login: demo, parol: SEED_PASSWORD yoki demo12345
 *   SEED_LOGIN=namoyish npm run db:seed
 *
 * Diqqat: ishlab turgan (haqiqiy mijozlar) bazasida ishga tushirmang.
 */
import { eq, sql } from "drizzle-orm";
import { db, pool } from "../src/db";
import { cashAccounts, users, warehouses } from "../src/db/schema";
import { registerOrganization, createUser } from "../src/server/auth";
import { createCashAccount, createCustomer, createProduct, createSupplier, setExchangeRate } from "../src/server/catalog";
import { recordPayment } from "../src/server/payments";
import type { Ctx } from "../src/server/permissions";
import { createSale } from "../src/server/sales";
import { createShipment, receiveShipment, setShipmentStatus } from "../src/server/shipments";

const login = process.env.SEED_LOGIN ?? "demo";
const password = process.env.SEED_PASSWORD ?? "demo12345";

if (process.env.NODE_ENV === "production" && process.env.SEED_FORCE !== "1") {
  console.error("Production muhitida demo ma'lumot yozilmaydi (majburan: SEED_FORCE=1).");
  process.exit(1);
}

const [exists] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.login}) = lower(${login})`);
if (exists) {
  console.error(`"${login}" logini allaqachon bor. Boshqa SEED_LOGIN bering.`);
  await pool.end();
  process.exit(1);
}

const { orgId, userId } = await registerOrganization({
  orgName: "Nur Tekstil Import",
  baseCurrency: "UZS",
  fullName: "Akmal Karimov",
  login,
  password,
});
const ctx: Ctx = { orgId, userId, role: "owner", baseCurrency: "UZS" };
const [wh] = await db.select().from(warehouses).where(eq(warehouses.orgId, orgId));
const [cash] = await db.select().from(cashAccounts).where(eq(cashAccounts.orgId, orgId));
const warehouseId = wh!.id;
const cashUzs = cash!.id;
const usdCash = await createCashAccount(ctx, { name: "Dollar kassa", type: "cash", currency: "USD" });
const bank = await createCashAccount(ctx, { name: "Hamkorbank hisob", type: "bank", currency: "UZS" });

const today = new Date().toISOString().slice(0, 10);
await setExchangeRate(ctx, { currency: "USD", rate: "12750", date: today });
await setExchangeRate(ctx, { currency: "CNY", rate: "1765", date: today });
await setExchangeRate(ctx, { currency: "TRY", rate: "372", date: today });

// Tovarlar (narxlar so'mda)
const P = [
  ["KR-101", "Ayollar qishki kurtkasi", "650000", "560000", "10"],
  ["KR-102", "Erkaklar puxovigi", "890000", "780000", "8"],
  ["KY-201", "Erkaklar klassik ko'ylagi", "185000", "150000", "20"],
  ["KY-202", "Ayollar bluzkasi", "160000", "130000", "20"],
  ["SH-301", "Jinsi shim (klassik)", "240000", "205000", "15"],
  ["SH-302", "Sport shim", "135000", "110000", "15"],
  ["TR-401", "Trikotaj sviter", "210000", "175000", "12"],
  ["KO-501", "Bolalar kombinezoni", "320000", "275000", "10"],
  ["PL-601", "Ayollar paltosi (kashemir)", "1250000", "1090000", "5"],
  ["FT-701", "Futbolka (paxta 100%)", "75000", "58000", "40"],
] as const;
const prod: Record<string, string> = {};
for (const [sku, name, retail, wholesale, min] of P) {
  const p = await createProduct(ctx, { sku, name, retailPrice: retail, wholesalePrice: wholesale, minStock: min, barcode: `478${sku.replace(/\D/g, "")}0000${sku.length}` });
  prod[sku] = p.id;
}

const china = await createSupplier(ctx, { name: "Guangzhou Huamei Textile", currency: "CNY", country: "Xitoy", phone: "+86 20 8888 1234" });
const turkey = await createSupplier(ctx, { name: "Istanbul Moda Tekstil", currency: "USD", country: "Turkiya", phone: "+90 212 555 0101" });
const cargo = await createSupplier(ctx, { name: "Silk Road Kargo", currency: "USD", country: "O'zbekiston", phone: "+998 71 200 3030" });

// 1-partiya: Xitoydan (CNY), yo'l va bojxona xarajatlari bilan — qabul qilingan
const sh1 = await createShipment(ctx, {
  supplierId: china.id,
  warehouseId,
  currency: "CNY",
  trackingInfo: "Konteyner MSKU 4021187, Urumchi orqali",
  items: [
    { productId: prod["KR-101"]!, quantity: "120", unitPrice: "210" },
    { productId: prod["KR-102"]!, quantity: "80", unitPrice: "295" },
    { productId: prod["KO-501"]!, quantity: "60", unitPrice: "98" },
    { productId: prod["FT-701"]!, quantity: "400", unitPrice: "19" },
  ],
  costs: [
    { type: "freight", amount: "1400", currency: "USD", supplierId: cargo.id, description: "Guangzhou → Toshkent" },
    { type: "customs_duty", amount: "9500000", currency: "UZS", description: "Bojxona to'lovi" },
    { type: "certification", amount: "1200000", currency: "UZS", description: "Sertifikat" },
  ],
});
await receiveShipment(ctx, sh1.id, { exchangeRate: "1765", costRates: {} });

// 2-partiya: Turkiyadan (USD) — qabul qilingan
const sh2 = await createShipment(ctx, {
  supplierId: turkey.id,
  warehouseId,
  currency: "USD",
  items: [
    { productId: prod["KY-201"]!, quantity: "150", unitPrice: "7.8" },
    { productId: prod["KY-202"]!, quantity: "150", unitPrice: "6.5" },
    { productId: prod["SH-301"]!, quantity: "100", unitPrice: "10.2" },
    { productId: prod["SH-302"]!, quantity: "90", unitPrice: "5.4" },
    { productId: prod["TR-401"]!, quantity: "16", unitPrice: "8.9" },
    { productId: prod["PL-601"]!, quantity: "6", unitPrice: "61" },
  ],
  costs: [
    { type: "freight", amount: "450", currency: "USD", supplierId: cargo.id, description: "Istanbul → Toshkent avto" },
    { type: "customs_duty", amount: "5500000", currency: "UZS", description: "Bojxona to'lovi" },
  ],
});
await receiveShipment(ctx, sh2.id, { exchangeRate: "12750" });

// 3-partiya: yo'lda
const sh3 = await createShipment(ctx, {
  supplierId: china.id,
  warehouseId,
  currency: "CNY",
  trackingInfo: "Konteyner TGHU 7730452 — Qozog'iston chegarasida",
  items: [
    { productId: prod["KR-101"]!, quantity: "150", unitPrice: "205" },
    { productId: prod["TR-401"]!, quantity: "200", unitPrice: "52" },
  ],
  costs: [{ type: "freight", amount: "2600", currency: "USD", supplierId: cargo.id }],
});
await setShipmentStatus(ctx, sh3.id, "ordered");
await setShipmentStatus(ctx, sh3.id, "in_transit");

// Boshlang'ich kassa va ta'minotchilarga qisman to'lov
await recordPayment(ctx, { kind: "income", cashAccountId: bank.id, amount: "250000000", expenseCategory: "Boshlang'ich qoldiq" });
await recordPayment(ctx, { kind: "income", cashAccountId: usdCash.id, amount: "12000", expenseCategory: "Boshlang'ich qoldiq" });
await recordPayment(ctx, { kind: "supplier_out", cashAccountId: usdCash.id, supplierId: turkey.id, amount: "6000" });
await recordPayment(ctx, { kind: "supplier_out", cashAccountId: usdCash.id, supplierId: cargo.id, amount: "1400" });
await recordPayment(ctx, { kind: "expense", cashAccountId: bank.id, amount: "9000000", expenseCategory: "Do'kon ijarasi" });
await recordPayment(ctx, { kind: "expense", cashAccountId: bank.id, amount: "2500000", expenseCategory: "Yuk tashish (shahar ichida)" });

// Mijozlar
const C = [
  ["Ippodrom: Dilshod aka", "+998 90 111 22 33", "60000000"],
  ["Abu Saxiy: Rustam opt", "+998 93 444 55 66", "100000000"],
  ["Chorsu: Gulnora opa", "+998 97 777 88 99", "30000000"],
  ["Samarqand: Bahodir savdo", "+998 91 520 10 20", "80000000"],
  ["Farg'ona: Moda Market", "+998 99 300 40 50", "50000000"],
] as const;
const cust: string[] = [];
for (const [name, phone, limit] of C) cust.push((await createCustomer(ctx, { name, phone, creditLimit: limit })).id);

// Sotuvlar: naqd, nasiya, ulgurji
type Line = [string, string, string];
const sell = (customer: string | null, lines: Line[], paid: string, opts: { due?: string; account?: string } = {}) =>
  createSale(ctx, {
    customerId: customer,
    warehouseId,
    currency: "UZS",
    items: lines.map(([sku, quantity, unitPrice]) => ({ productId: prod[sku]!, quantity, unitPrice })),
    paidAmount: paid,
    cashAccountId: paid !== "0" ? (opts.account ?? cashUzs) : null,
    dueDate: opts.due ?? null,
  });

await sell(cust[1]!, [["KR-101", "40", "560000"], ["KR-102", "25", "780000"], ["FT-701", "150", "58000"]], "30000000", { due: "2027-01-15", account: bank.id });
await sell(cust[0]!, [["KY-201", "40", "150000"], ["KY-202", "35", "130000"], ["SH-301", "25", "205000"]], "8000000", { due: "2027-01-10" });
await sell(cust[3]!, [["KO-501", "30", "275000"], ["FT-701", "120", "58000"], ["SH-302", "40", "110000"]], "15000000", { due: "2027-01-20", account: bank.id });
await sell(cust[2]!, [["KY-202", "20", "130000"], ["TR-401", "10", "175000"]], "4350000");
await sell(cust[4]!, [["KR-101", "15", "560000"], ["SH-301", "20", "205000"]], "0", { due: "2027-01-25" });
await sell(null, [["PL-601", "2", "1250000"], ["KY-201", "3", "185000"]], "3055000");
await sell(null, [["KR-102", "2", "890000"], ["FT-701", "6", "75000"]], "2230000");
await sell(null, [["SH-302", "4", "135000"], ["KO-501", "2", "320000"]], "1180000");
await sell(null, [["KR-101", "3", "650000"], ["TR-401", "2", "210000"]], "2370000");

// Mijozlardan qisman to'lovlar
await recordPayment(ctx, { kind: "customer_in", cashAccountId: bank.id, customerId: cust[1]!, amount: "20000000" });
await recordPayment(ctx, { kind: "customer_in", cashAccountId: cashUzs, customerId: cust[0]!, amount: "5000000" });

// Sotuvchi xodim (tannarx va foydani ko'rmaydi)
await createUser(ctx, { fullName: "Sardor (sotuvchi)", login: `${login}_sotuvchi`, password, role: "seller" });

console.log(`Demo kompaniya tayyor: "Nur Tekstil Import"\n  login: ${login}\n  parol: ${password}\n  sotuvchi: ${login}_sotuvchi`);
await pool.end();
