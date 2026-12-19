import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { partyLedger, sales, stockLots } from "@/db/schema";
import { createCashAccount, setExchangeRate } from "@/server/catalog";
import { adjustStock, getStock, transferStock } from "@/server/inventory";
import { cancelPayment, getPartyBalances, listCashBalances, recordPayment } from "@/server/payments";
import { cancelSale, createSale } from "@/server/sales";
import {
  createShipment,
  getShipment,
  getShipmentProfit,
  receiveShipment,
  setShipmentStatus,
  updateShipment,
} from "@/server/shipments";
import { getDashboard } from "@/server/reports";
import { createWarehouse } from "@/server/catalog";
import { customer, fundCash, newOrg, product, stockIn, supplier } from "./helpers";

const stockOf = async (org: Awaited<ReturnType<typeof newOrg>>, productId: string, warehouseId?: string) => {
  const rows = await getStock(org.ctx, { warehouseId });
  return rows.find((r) => r.productId === productId)!;
};

describe("Xorijdan partiya: tannarx va ta'minotchi qarzi", () => {
  it("qo'shimcha xarajatlar tovarlarga to'g'ri taqsimlanadi va qarz yoziladi", async () => {
    const org = await newOrg();
    const a = await product(org.ctx, "Ko'ylak");
    const b = await product(org.ctx, "Kurtka");
    const sup = await supplier(org.ctx, "USD");
    const logistics = await supplier(org.ctx, "USD");

    const sh = await createShipment(org.ctx, {
      supplierId: sup.id,
      warehouseId: org.warehouseId,
      currency: "USD",
      items: [
        { productId: a.id, quantity: "100", unitPrice: "2" }, // 200 USD
        { productId: b.id, quantity: "50", unitPrice: "12" }, // 600 USD
      ],
      costs: [
        { type: "freight", amount: "100", currency: "USD", supplierId: logistics.id }, // 1 200 000 so'm
        { type: "customs_duty", amount: "400000", currency: "UZS" },
      ],
    });
    await setShipmentStatus(org.ctx, sh.id, "in_transit");
    const res = await receiveShipment(org.ctx, sh.id, { exchangeRate: "12000" });

    // Jami qo'shimcha: 1 600 000 so'm, qiymat bo'yicha 25% / 75%
    const byProduct = new Map(res.landed.map((l) => [l.productId, l.landedUnitCost]));
    expect(byProduct.get(a.id)).toBe("28000.000000");
    expect(byProduct.get(b.id)).toBe("168000.000000");

    expect((await stockOf(org, a.id)).quantity).toBe("100.000");
    expect((await stockOf(org, b.id)).value).toBe("8400000.00");

    expect(await getPartyBalances(org.ctx, "supplier", sup.id)).toEqual([{ currency: "USD", balance: "800.00" }]);
    expect(await getPartyBalances(org.ctx, "supplier", logistics.id)).toEqual([{ currency: "USD", balance: "100.00" }]);

    const detail = await getShipment(org.ctx, sh.id);
    expect(detail.status).toBe("received");
  });

  it("qabul qilingan partiyani o'zgartirib ham, qayta qabul qilib ham bo'lmaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    const { shipment, supplier: sup } = await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }]);
    await expect(receiveShipment(org.ctx, shipment.id, { exchangeRate: "12000" })).rejects.toThrow(/allaqachon/);
    await expect(
      updateShipment(org.ctx, shipment.id, {
        supplierId: sup.id,
        warehouseId: org.warehouseId,
        currency: "USD",
        items: [{ productId: p.id, quantity: "99", unitPrice: "1" }],
      }),
    ).rejects.toThrow(/o'zgartirib bo'lmaydi/);
    await expect(setShipmentStatus(org.ctx, shipment.id, "cancelled")).rejects.toThrow();
    expect((await stockOf(org, p.id)).quantity).toBe("10.000");
  });

  it("bir vaqtda ikki marta qabul qilinsa ham tovar faqat bir marta kiradi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    const sup = await supplier(org.ctx);
    const sh = await createShipment(org.ctx, {
      supplierId: sup.id,
      warehouseId: org.warehouseId,
      currency: "USD",
      items: [{ productId: p.id, quantity: "10", unitPrice: "1" }],
    });
    const results = await Promise.allSettled([
      receiveShipment(org.ctx, sh.id, { exchangeRate: "12000" }),
      receiveShipment(org.ctx, sh.id, { exchangeRate: "12000" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await stockOf(org, p.id)).quantity).toBe("10.000");
    expect(await getPartyBalances(org.ctx, "supplier", sup.id)).toEqual([{ currency: "USD", balance: "10.00" }]);
  });

  it("kurs kiritilmagan bo'lsa qabul qilmaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    const sup = await supplier(org.ctx, "CNY");
    const sh = await createShipment(org.ctx, {
      supplierId: sup.id,
      warehouseId: org.warehouseId,
      currency: "CNY",
      items: [{ productId: p.id, quantity: "1", unitPrice: "1" }],
    });
    await expect(receiveShipment(org.ctx, sh.id)).rejects.toThrow(/CNY uchun kurs/);
    await setExchangeRate(org.ctx, { currency: "CNY", rate: "1700", date: new Date().toISOString().slice(0, 10) });
    await receiveShipment(org.ctx, sh.id);
    expect((await stockOf(org, p.id)).value).toBe("1700.00");
  });
});

describe("Sotuv: FIFO tannarx, nasiya va to'lovlar", () => {
  it("eng eski partiyadan sotadi va foydani aniq hisoblaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    const first = await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }], { rate: "10000" }); // 10 000
    const second = await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "2" }], { rate: "10000" }); // 20 000

    const sale = await createSale(org.ctx, {
      warehouseId: org.warehouseId,
      currency: "UZS",
      items: [{ productId: p.id, quantity: "15", unitPrice: "30000" }],
      paidAmount: "450000",
      cashAccountId: org.cashId,
    });
    // 10 × 10 000 + 5 × 20 000 = 200 000
    expect(sale.costTotal).toBe("200000.00");
    expect(sale.total).toBe("450000.00");

    const p1 = await getShipmentProfit(org.ctx, first.shipment.id);
    expect(p1).toMatchObject({ soldQty: "10", revenue: "300000.00", cost: "100000.00", profit: "200000.00", remainingQty: "0" });
    const p2 = await getShipmentProfit(org.ctx, second.shipment.id);
    expect(p2).toMatchObject({ soldQty: "5", revenue: "150000.00", cost: "100000.00", remainingQty: "5" });

    const cash = await listCashBalances(org.ctx);
    expect(cash[0]!.balance).toBe("450000.00");
  });

  it("chegirma tovarlarning haqiqiy sotuv narxiga taqsimlanadi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    const { shipment } = await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }], { rate: "10000" });
    await createSale(org.ctx, {
      warehouseId: org.warehouseId,
      currency: "UZS",
      items: [{ productId: p.id, quantity: "10", unitPrice: "20000" }],
      discount: "50000",
      paidAmount: "150000",
      cashAccountId: org.cashId,
    });
    const profit = await getShipmentProfit(org.ctx, shipment.id);
    expect(profit.revenue).toBe("150000.00");
    expect(profit.profit).toBe("50000.00");
  });

  it("tovar yetmasa sotuv umuman yozilmaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx, "Telefon");
    const q = await product(org.ctx, "Chexol");
    await stockIn(org, [
      { productId: p.id, quantity: "5", unitPrice: "100" },
      { productId: q.id, quantity: "1", unitPrice: "1" },
    ]);
    await expect(
      createSale(org.ctx, {
        warehouseId: org.warehouseId,
        currency: "UZS",
        items: [
          { productId: p.id, quantity: "2", unitPrice: "1" },
          { productId: q.id, quantity: "3", unitPrice: "1" },
        ],
        paidAmount: "5",
        cashAccountId: org.cashId,
      }),
    ).rejects.toThrow(/Chexol.*yetarli emas/);
    expect((await stockOf(org, p.id)).quantity).toBe("5.000");
    expect(await db.select().from(sales).where(eq(sales.orgId, org.ctx.orgId))).toHaveLength(0);
    expect((await listCashBalances(org.ctx))[0]!.balance).toBe("0.00");
  });

  it("parallel sotuvlarda qoldiq hech qachon manfiy bo'lmaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    await stockIn(org, [{ productId: p.id, quantity: "5", unitPrice: "1" }]);
    const attempts = await Promise.allSettled(
      Array.from({ length: 12 }, () =>
        createSale(org.ctx, {
          warehouseId: org.warehouseId,
          currency: "UZS",
          items: [{ productId: p.id, quantity: "1", unitPrice: "1000" }],
          paidAmount: "1000",
          cashAccountId: org.cashId,
        }),
      ),
    );
    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(5);
    expect((await stockOf(org, p.id)).quantity).toBe("0.000");
    expect((await listCashBalances(org.ctx))[0]!.balance).toBe("5000.00");
    const lots = await db.select().from(stockLots).where(eq(stockLots.productId, p.id));
    expect(lots.every((l) => Number(l.qtyRemaining) >= 0)).toBe(true);
  });

  it("nasiya: mijoz qarzi, qisman to'lov va boshqa valyutada to'lash", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    await stockIn(org, [{ productId: p.id, quantity: "100", unitPrice: "1" }]);
    const c = await customer(org.ctx);
    const usd = await createCashAccount(org.ctx, { name: "Dollar kassa", type: "cash", currency: "USD" });

    await createSale(org.ctx, {
      customerId: c.id,
      warehouseId: org.warehouseId,
      currency: "USD",
      exchangeRate: "12500",
      items: [{ productId: p.id, quantity: "10", unitPrice: "5" }],
      paidAmount: "20",
      cashAccountId: usd.id,
    });
    expect(await getPartyBalances(org.ctx, "customer", c.id)).toEqual([{ currency: "USD", balance: "30.00" }]);

    // Mijoz 250 000 so'm to'lab, 20 USD qarzini yopdi
    await recordPayment(org.ctx, {
      kind: "customer_in",
      customerId: c.id,
      cashAccountId: org.cashId,
      amount: "250000",
      settledCurrency: "USD",
      settledAmount: "20",
    });
    expect(await getPartyBalances(org.ctx, "customer", c.id)).toEqual([{ currency: "USD", balance: "10.00" }]);
    const balances = Object.fromEntries((await listCashBalances(org.ctx)).map((b) => [b.currency, b.balance]));
    expect(balances).toEqual({ UZS: "250000.00", USD: "20.00" });
  });

  it("anonim xaridor nasiyaga ololmaydi, ortiqcha to'lov qabul qilinmaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }]);
    const base = { warehouseId: org.warehouseId, currency: "UZS" as const, items: [{ productId: p.id, quantity: "1", unitPrice: "1000" }] };
    await expect(createSale(org.ctx, { ...base, paidAmount: "0" })).rejects.toThrow(/mijozni tanlang/);
    await expect(createSale(org.ctx, { ...base, paidAmount: "2000", cashAccountId: org.cashId })).rejects.toThrow(/katta/);
    await expect(createSale(org.ctx, { ...base, discount: "1001", paidAmount: "0" })).rejects.toThrow(/Chegirma/);
  });

  it("qarz limitidan oshib ketishga yo'l qo'ymaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    await stockIn(org, [{ productId: p.id, quantity: "100", unitPrice: "1" }]);
    const c = await customer(org.ctx, "1000000");
    const sell = (price: string) =>
      createSale(org.ctx, {
        customerId: c.id,
        warehouseId: org.warehouseId,
        currency: "UZS",
        items: [{ productId: p.id, quantity: "1", unitPrice: price }],
      });
    await sell("600000");
    await expect(sell("500000")).rejects.toThrow(/limit/);
    await sell("400000"); // aynan limitgacha
    expect(await getPartyBalances(org.ctx, "customer", c.id)).toEqual([{ currency: "UZS", balance: "1000000.00" }]);
  });

  it("parallel nasiya sotuvlar ham limitdan oshmaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    await stockIn(org, [{ productId: p.id, quantity: "100", unitPrice: "1" }]);
    const c = await customer(org.ctx, "500000");
    await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        createSale(org.ctx, {
          customerId: c.id,
          warehouseId: org.warehouseId,
          currency: "UZS",
          items: [{ productId: p.id, quantity: "1", unitPrice: "100000" }],
        }),
      ),
    );
    expect(await getPartyBalances(org.ctx, "customer", c.id)).toEqual([{ currency: "UZS", balance: "500000.00" }]);
  });

  it("sotuvni bekor qilish: tovar, pul va qarz to'liq qaytadi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    const { shipment } = await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }], { rate: "10000" });
    const c = await customer(org.ctx);
    const sale = await createSale(org.ctx, {
      customerId: c.id,
      warehouseId: org.warehouseId,
      currency: "UZS",
      items: [{ productId: p.id, quantity: "4", unitPrice: "25000" }],
      paidAmount: "60000",
      cashAccountId: org.cashId,
    });
    expect(await getPartyBalances(org.ctx, "customer", c.id)).toEqual([{ currency: "UZS", balance: "40000.00" }]);

    await expect(cancelSale(org.ctx, sale.id, "")).rejects.toThrow(/sababini/);
    await cancelSale(org.ctx, sale.id, "Mijoz qaytardi");
    expect((await stockOf(org, p.id)).quantity).toBe("10.000");
    expect((await stockOf(org, p.id)).value).toBe("100000.00");
    expect(await getPartyBalances(org.ctx, "customer", c.id)).toEqual([]);
    expect((await listCashBalances(org.ctx))[0]!.balance).toBe("0.00");
    expect((await getShipmentProfit(org.ctx, shipment.id)).soldQty).toBe("0");
    await expect(cancelSale(org.ctx, sale.id, "yana")).rejects.toThrow(/allaqachon/);
  });

  it("kassada pul yetmasa qaytarib bo'lmaydi (kassa manfiy bo'lmaydi)", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }]);
    const sale = await createSale(org.ctx, {
      warehouseId: org.warehouseId,
      currency: "UZS",
      items: [{ productId: p.id, quantity: "1", unitPrice: "1000" }],
      paidAmount: "1000",
      cashAccountId: org.cashId,
    });
    await recordPayment(org.ctx, { kind: "expense", cashAccountId: org.cashId, amount: "600", expenseCategory: "Ijara" });
    await expect(cancelSale(org.ctx, sale.id, "qaytdi")).rejects.toThrow(/yetarli emas/);
    expect((await stockOf(org, p.id)).quantity).toBe("9.000");
  });
});

describe("Kassa va to'lovlar", () => {
  it("ta'minotchiga avans, keyin partiya qabul qilinishi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    const sup = await supplier(org.ctx, "USD");
    const usd = await createCashAccount(org.ctx, { name: "USD bank", type: "bank", currency: "USD" });
    await fundCash(org, "5000", usd.id);
    await recordPayment(org.ctx, { kind: "supplier_out", supplierId: sup.id, cashAccountId: usd.id, amount: "300" });
    expect(await getPartyBalances(org.ctx, "supplier", sup.id)).toEqual([{ currency: "USD", balance: "-300.00" }]);
    const sh = await createShipment(org.ctx, {
      supplierId: sup.id,
      warehouseId: org.warehouseId,
      currency: "USD",
      items: [{ productId: p.id, quantity: "100", unitPrice: "10" }],
    });
    await receiveShipment(org.ctx, sh.id, { exchangeRate: "12000" });
    expect(await getPartyBalances(org.ctx, "supplier", sup.id)).toEqual([{ currency: "USD", balance: "700.00" }]);
  });

  it("hisobda pul yetmasa to'lov o'tmaydi", async () => {
    const org = await newOrg();
    await fundCash(org, "100");
    await expect(
      recordPayment(org.ctx, { kind: "expense", cashAccountId: org.cashId, amount: "100.01", expenseCategory: "Ijara" }),
    ).rejects.toThrow(/yetarli emas/);
  });

  it("valyuta ayirboshlash (o'tkazma) va uni bekor qilish", async () => {
    const org = await newOrg();
    const usd = await createCashAccount(org.ctx, { name: "USD", type: "cash", currency: "USD" });
    await fundCash(org, "1250000");
    await expect(
      recordPayment(org.ctx, { kind: "transfer", cashAccountId: org.cashId, toCashAccountId: usd.id, amount: "1250000" }),
    ).rejects.toThrow(/summani/);
    const t = await recordPayment(org.ctx, {
      kind: "transfer",
      cashAccountId: org.cashId,
      toCashAccountId: usd.id,
      amount: "1250000",
      toAmount: "100",
    });
    let bal = Object.fromEntries((await listCashBalances(org.ctx)).map((b) => [b.currency, b.balance]));
    expect(bal).toEqual({ UZS: "0.00", USD: "100.00" });
    await cancelPayment(org.ctx, t.id);
    bal = Object.fromEntries((await listCashBalances(org.ctx)).map((b) => [b.currency, b.balance]));
    expect(bal).toEqual({ UZS: "1250000.00", USD: "0.00" });
    await expect(cancelPayment(org.ctx, t.id)).rejects.toThrow(/allaqachon/);
  });

  it("parallel xarajatlar kassani manfiyga tushirmaydi", async () => {
    const org = await newOrg();
    await fundCash(org, "1000");
    await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        recordPayment(org.ctx, { kind: "expense", cashAccountId: org.cashId, amount: "300", expenseCategory: "x" }),
      ),
    );
    expect((await listCashBalances(org.ctx))[0]!.balance).toBe("100.00");
  });

  it("sotuvga bog'liq to'lovni alohida bekor qilib bo'lmaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    await stockIn(org, [{ productId: p.id, quantity: "1", unitPrice: "1" }]);
    const c = await customer(org.ctx);
    await createSale(org.ctx, {
      customerId: c.id,
      warehouseId: org.warehouseId,
      currency: "UZS",
      items: [{ productId: p.id, quantity: "1", unitPrice: "1000" }],
      paidAmount: "1000",
      cashAccountId: org.cashId,
    });
    const [entry] = await db
      .select()
      .from(partyLedger)
      .where(and(eq(partyLedger.partyId, c.id), eq(partyLedger.refType, "payment")));
    await expect(cancelPayment(org.ctx, entry!.refId)).rejects.toThrow(/sotuvni bekor/);
  });
});

describe("Ombor: inventarizatsiya va ko'chirish", () => {
  it("sanoq natijasi bo'yicha qoldiqni to'g'rilaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }], { rate: "10000" });
    await adjustStock(org.ctx, { warehouseId: org.warehouseId, reason: "Sanoq", lines: [{ productId: p.id, countedQty: "7" }] });
    expect((await stockOf(org, p.id)).quantity).toBe("7.000");
    await adjustStock(org.ctx, { warehouseId: org.warehouseId, lines: [{ productId: p.id, countedQty: "9" }] });
    const s = await stockOf(org, p.id);
    expect(s.quantity).toBe("9.000");
    expect(s.value).toBe("90000.00"); // ortiqcha oxirgi tannarx bilan kirdi
    const fresh = await product(org.ctx);
    await expect(
      adjustStock(org.ctx, { warehouseId: org.warehouseId, lines: [{ productId: fresh.id, countedQty: "1" }] }),
    ).rejects.toThrow(/tannarx/);
  });

  it("ko'chirishda tannarx va partiya saqlanadi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    const wh2 = await createWarehouse(org.ctx, { name: "Do'kon" });
    const { shipment } = await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }], { rate: "10000" });
    await transferStock(org.ctx, {
      fromWarehouseId: org.warehouseId,
      toWarehouseId: wh2.id,
      lines: [{ productId: p.id, quantity: "4" }],
    });
    expect((await stockOf(org, p.id, org.warehouseId)).quantity).toBe("6.000");
    expect((await stockOf(org, p.id, wh2.id)).quantity).toBe("4.000");
    expect((await stockOf(org, p.id)).value).toBe("100000.00");
    await createSale(org.ctx, {
      warehouseId: wh2.id,
      currency: "UZS",
      items: [{ productId: p.id, quantity: "4", unitPrice: "15000" }],
      paidAmount: "60000",
      cashAccountId: org.cashId,
    });
    expect((await getShipmentProfit(org.ctx, shipment.id)).profit).toBe("20000.00");
    await expect(
      transferStock(org.ctx, { fromWarehouseId: wh2.id, toWarehouseId: org.warehouseId, lines: [{ productId: p.id, quantity: "1" }] }),
    ).rejects.toThrow(/yetarli emas/);
  });
});

describe("Rahbar paneli", () => {
  it("asosiy ko'rsatkichlarni to'g'ri hisoblaydi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx, "Tovar", { minStock: "5" });
    await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }], { rate: "10000" });
    const c = await customer(org.ctx);
    await createSale(org.ctx, {
      customerId: c.id,
      warehouseId: org.warehouseId,
      currency: "UZS",
      items: [{ productId: p.id, quantity: "6", unitPrice: "15000" }],
      paidAmount: "50000",
      cashAccountId: org.cashId,
    });
    await recordPayment(org.ctx, { kind: "expense", cashAccountId: org.cashId, amount: "10000", expenseCategory: "Ijara" });
    const d = await getDashboard(org.ctx);
    expect(d.todaySales).toEqual({ count: 1, revenue: "90000.00", cost: "60000.00", grossProfit: "30000.00" });
    expect(d.monthExpenses.totalBase).toBe("10000.00");
    expect(d.monthNetProfit).toBe("20000.00");
    expect(d.receivables.totals).toEqual([{ currency: "UZS", amount: "40000.00" }]);
    expect(d.payables.totals).toEqual([{ currency: "USD", amount: "10.00" }]);
    expect(d.stockValue).toBe("40000.00");
    expect(d.lowStockCount).toBe(1);
    expect(d.cash[0]!.balance).toBe("40000.00");
  });
});
