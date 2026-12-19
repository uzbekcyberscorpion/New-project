import { describe, expect, it } from "vitest";
import {
  changePassword,
  createUser,
  getSessionUser,
  login,
  logout,
  registerOrganization,
  setUserActive,
} from "@/server/auth";
import { getCustomer, getProduct, listProducts, updateProduct } from "@/server/catalog";
import { getStock } from "@/server/inventory";
import { recordPayment } from "@/server/payments";
import { getDashboard } from "@/server/reports";
import { cancelSale, createSale, getSale, listSales } from "@/server/sales";
import { getShipment, getShipmentProfit, receiveShipment } from "@/server/shipments";
import { customer, newOrg, product, stockIn } from "./helpers";

describe("Tashkilotlar orasida ma'lumot ajratilgan", () => {
  it("boshqa tashkilot ma'lumotini ko'rib ham, o'zgartirib ham bo'lmaydi", async () => {
    const a = await newOrg();
    const b = await newOrg();
    const pa = await product(a.ctx, "A tovari");
    const ca = await customer(a.ctx);
    const { shipment } = await stockIn(a, [{ productId: pa.id, quantity: "10", unitPrice: "1" }]);
    const sale = await createSale(a.ctx, {
      warehouseId: a.warehouseId,
      currency: "UZS",
      items: [{ productId: pa.id, quantity: "1", unitPrice: "100" }],
      paidAmount: "100",
      cashAccountId: a.cashId,
    });

    await expect(getProduct(b.ctx, pa.id)).rejects.toThrow(/topilmadi/);
    await expect(getCustomer(b.ctx, ca.id)).rejects.toThrow(/topilmadi/);
    await expect(getShipment(b.ctx, shipment.id)).rejects.toThrow(/topilmadi/);
    await expect(getSale(b.ctx, sale.id)).rejects.toThrow(/topilmadi/);
    await expect(cancelSale(b.ctx, sale.id, "x")).rejects.toThrow(/topilmadi/);
    await expect(
      updateProduct(b.ctx, pa.id, { sku: "HACK", name: "hack" }),
    ).rejects.toThrow(/topilmadi/);
    expect(await listProducts(b.ctx)).toHaveLength(0);
    expect(await listSales(b.ctx)).toHaveLength(0);
    expect((await getStock(b.ctx)).length).toBe(0);

    // B tashkiloti A ning ombori, tovari yoki kassasidan foydalana olmaydi
    await expect(
      createSale(b.ctx, {
        warehouseId: a.warehouseId,
        currency: "UZS",
        items: [{ productId: pa.id, quantity: "1", unitPrice: "1" }],
        paidAmount: "1",
        cashAccountId: a.cashId,
      }),
    ).rejects.toThrow(/topilmadi/);
    await expect(
      createSale(b.ctx, {
        warehouseId: b.warehouseId,
        currency: "UZS",
        items: [{ productId: pa.id, quantity: "1", unitPrice: "1" }],
        paidAmount: "1",
        cashAccountId: b.cashId,
      }),
    ).rejects.toThrow(/topilmadi/);
    await expect(
      recordPayment(b.ctx, { kind: "expense", cashAccountId: a.cashId, amount: "1", expenseCategory: "x" }),
    ).rejects.toThrow(/topilmadi/);
  });
});

describe("Lavozimlar bo'yicha ruxsatlar", () => {
  it("sotuvchi faqat ruxsat etilgan amallarni bajaradi va tannarxni ko'rmaydi", async () => {
    const org = await newOrg();
    const seller = await org.as("seller");
    const p = await product(org.ctx);
    const { shipment } = await stockIn(org, [{ productId: p.id, quantity: "10", unitPrice: "1" }]);

    const sale = await createSale(seller, {
      warehouseId: org.warehouseId,
      currency: "UZS",
      items: [{ productId: p.id, quantity: "1", unitPrice: "20000" }],
      paidAmount: "20000",
      cashAccountId: org.cashId,
    });
    expect((await getSale(seller, sale.id)).costTotal).toBeNull();
    expect((await getStock(seller))[0]!.value).toBeNull();
    expect((await getShipment(seller, shipment.id)).items[0]!.landedUnitCost).toBeNull();

    await expect(cancelSale(seller, sale.id, "x")).rejects.toThrow(/ruxsat/);
    await expect(getDashboard(seller)).rejects.toThrow(/ruxsat/);
    await expect(getShipmentProfit(seller, shipment.id)).rejects.toThrow(/ruxsat/);
    await expect(receiveShipment(seller, shipment.id)).rejects.toThrow(/ruxsat/);
    await expect(
      recordPayment(seller, { kind: "expense", cashAccountId: org.cashId, amount: "1", expenseCategory: "x" }),
    ).rejects.toThrow(/ruxsat/);
    await expect(createUser(seller, { fullName: "X", login: "xxx_seller", password: "password123", role: "admin" })).rejects.toThrow(/ruxsat/);
  });

  it("omborchi sotuv qila olmaydi", async () => {
    const org = await newOrg();
    const wh = await org.as("warehouse");
    const p = await product(org.ctx);
    await expect(
      createSale(wh, { warehouseId: org.warehouseId, currency: "UZS", items: [{ productId: p.id, quantity: "1", unitPrice: "1" }] }),
    ).rejects.toThrow(/ruxsat/);
  });
});

describe("Kirish tizimi", () => {
  const uniqueLogin = () => `user_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  it("to'g'ri parol bilan kiradi, noto'g'ri bilan kirmaydi; chiqish sessiyani yopadi", async () => {
    const loginName = uniqueLogin();
    await registerOrganization({ orgName: "Firma", fullName: "Ali", login: loginName, password: "secret-pass-1" });
    await expect(login(loginName, "wrong-password")).rejects.toThrow(/noto'g'ri/);
    await expect(login("no_such_user_zzz", "secret-pass-1")).rejects.toThrow(/noto'g'ri/);
    const { token } = await login(loginName.toUpperCase(), "secret-pass-1");
    const u = await getSessionUser(token);
    expect(u?.ctx.role).toBe("owner");
    expect(await getSessionUser("fake-token")).toBeNull();
    await logout(token);
    expect(await getSessionUser(token)).toBeNull();
  });

  it("5 marta noto'g'ri urinishdan keyin hisob vaqtincha bloklanadi", async () => {
    const loginName = uniqueLogin();
    await registerOrganization({ orgName: "Firma", fullName: "Ali", login: loginName, password: "secret-pass-1" });
    for (let i = 0; i < 5; i++) await expect(login(loginName, "bad-password")).rejects.toThrow();
    await expect(login(loginName, "secret-pass-1")).rejects.toThrow(/15 daqiqadan/);
  });

  it("login takrorlanmaydi, parol qisqa bo'lmaydi", async () => {
    const loginName = uniqueLogin();
    await registerOrganization({ orgName: "Firma", fullName: "Ali", login: loginName, password: "secret-pass-1" });
    await expect(
      registerOrganization({ orgName: "Firma2", fullName: "Vali", login: loginName.toUpperCase(), password: "secret-pass-2" }),
    ).rejects.toThrow(/band/);
    await expect(
      registerOrganization({ orgName: "Firma3", fullName: "Vali", login: uniqueLogin(), password: "123" }),
    ).rejects.toThrow(/8 ta/);
  });

  it("xodim o'chirilsa darhol tizimdan chiqariladi; parol almashsa eski sessiyalar yopiladi", async () => {
    const org = await newOrg();
    const staffLogin = uniqueLogin();
    const staff = await createUser(org.ctx, { fullName: "Sotuvchi", login: staffLogin, password: "password-123", role: "seller" });
    const { token } = await login(staffLogin, "password-123");
    expect(await getSessionUser(token)).not.toBeNull();
    await setUserActive(org.ctx, staff.id, false);
    expect(await getSessionUser(token)).toBeNull();
    await expect(login(staffLogin, "password-123")).rejects.toThrow(/faol emas/);
    await expect(setUserActive(org.ctx, org.ctx.userId, false)).rejects.toThrow(/O'zingizni/);

    await setUserActive(org.ctx, staff.id, true);
    const s2 = await login(staffLogin, "password-123");
    const ctx = (await getSessionUser(s2.token))!.ctx;
    await expect(changePassword(ctx, "wrong", "new-password-1")).rejects.toThrow(/noto'g'ri/);
    await changePassword(ctx, "password-123", "new-password-1");
    expect(await getSessionUser(s2.token)).toBeNull();
    await login(staffLogin, "new-password-1");
  });
});

describe("Kiritilgan ma'lumotlarni tekshirish", () => {
  it("noto'g'ri sonlar, manfiy narx va ortiqcha kasrlar rad etiladi", async () => {
    const org = await newOrg();
    const p = await product(org.ctx);
    const base = { warehouseId: org.warehouseId, currency: "UZS" as const };
    await expect(createSale(org.ctx, { ...base, items: [{ productId: p.id, quantity: "abc", unitPrice: "1" }] })).rejects.toThrow(/son kiriting/);
    await expect(createSale(org.ctx, { ...base, items: [{ productId: p.id, quantity: "0", unitPrice: "1" }] })).rejects.toThrow(/noldan katta/);
    await expect(createSale(org.ctx, { ...base, items: [{ productId: p.id, quantity: "1", unitPrice: "-5" }] })).rejects.toThrow(/manfiy/);
    await expect(createSale(org.ctx, { ...base, items: [{ productId: p.id, quantity: "1.0001", unitPrice: "1" }] })).rejects.toThrow(/xona/);
    await expect(createSale(org.ctx, { ...base, items: [] })).rejects.toThrow(/Kamida/);
    await expect(createSale(org.ctx, { ...base, currency: "XXX" as never, items: [{ productId: p.id, quantity: "1", unitPrice: "1" }] })).rejects.toThrow(/valyuta/);
    await expect(getProduct(org.ctx, "not-a-uuid")).rejects.toThrow(/topilmadi/);
  });

  it("bir xil artikul ikki marta kiritilmaydi", async () => {
    const org = await newOrg();
    await product(org.ctx, "A", { sku: "ABC-1" });
    await expect(product(org.ctx, "B", { sku: "abc-1" })).rejects.toThrow(/allaqachon/);
  });
});
