"use client";

import { Select } from "@/components/select";
import { useMemo, useState, useTransition } from "react";
import type { ActionState } from "@/lib/action";
import { FormMessage } from "./action-form";
import { type PickProduct, ProductPicker } from "./product-picker";

interface Product extends PickProduct {
  retailPrice: string;
  wholesalePrice: string;
}
interface Line { key: number; productId: string; quantity: string; unitPrice: string }

let seq = 1;
const n = (s: string) => {
  const v = Number(String(s).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(v) ? v : 0;
};
const show = (v: number) => v.toLocaleString("ru-RU", { maximumFractionDigits: 2 });

export function SaleForm({
  products,
  warehouses,
  customers,
  cashAccounts,
  availability,
  currencies,
  baseCurrency,
  rates,
  save,
}: {
  products: Product[];
  warehouses: { id: string; name: string }[];
  customers: { id: string; name: string; phone: string | null }[];
  cashAccounts: { id: string; name: string; currency: string }[];
  availability: Record<string, Record<string, string>>;
  currencies: readonly string[];
  baseCurrency: string;
  rates: Record<string, string>;
  save: (input: unknown) => Promise<ActionState>;
}) {
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [customerId, setCustomerId] = useState("");
  const [currency, setCurrency] = useState(baseCurrency);
  const [rate, setRate] = useState("");
  const [priceType, setPriceType] = useState<"retail" | "wholesale">("retail");
  const [lines, setLines] = useState<Line[]>([{ key: seq++, productId: "", quantity: "1", unitPrice: "" }]);
  const [discount, setDiscount] = useState("0");
  const [paid, setPaid] = useState("");
  const [cashAccountId, setCashAccountId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [state, setState] = useState<ActionState>(null);
  const [pending, start] = useTransition();

  const stock = availability[warehouseId] ?? {};
  const accounts = cashAccounts.filter((a) => a.currency === currency);
  const effectiveRate = currency === baseCurrency ? 1 : n(rate || rates[currency] || "0");
  // Tovar narxlari asosiy valyutada saqlangan — tanlangan valyutaga o'tkazamiz
  const defaultPrice = (p: Product) => {
    const basePrice = n(priceType === "retail" ? p.retailPrice : p.wholesalePrice);
    if (currency === baseCurrency) return basePrice ? String(basePrice) : "";
    return effectiveRate > 0 && basePrice ? (basePrice / effectiveRate).toFixed(2) : "";
  };

  const subtotal = useMemo(() => lines.reduce((a, l) => a + Math.round(n(l.quantity) * n(l.unitPrice) * 100) / 100, 0), [lines]);
  const total = Math.max(0, subtotal - n(discount));
  const paidNum = paid === "" ? 0 : n(paid);
  const debt = Math.max(0, total - paidNum);

  const setLine = (key: number, patch: Partial<Line>) => setLines((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lines.some((l) => !l.productId)) return setState({ ok: false, error: "Har bir qatorda tovarni tanlang" });
    if (paidNum > 0 && !cashAccountId && accounts.length !== 1) return setState({ ok: false, error: "Pul qabul qilinadigan kassani tanlang" });
    start(async () => {
      const res = await save({
        warehouseId,
        customerId: customerId || null,
        currency,
        exchangeRate: currency === baseCurrency ? null : rate || null,
        items: lines.map(({ productId, quantity, unitPrice }) => ({ productId, quantity, unitPrice })),
        discount: discount || "0",
        paidAmount: paid || "0",
        cashAccountId: paidNum > 0 ? cashAccountId || accounts[0]?.id || null : null,
        dueDate: dueDate || null,
        notes: notes || null,
      });
      setState(res);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="card grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="field">
          <label>Ombor</label>
          <Select className="input" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        </div>
        <div className="field sm:col-span-2">
          <label>Mijoz (nasiya uchun majburiy)</label>
          <Select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">— oddiy xaridor —</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>)}
          </Select>
        </div>
        <div className="field">
          <label>Valyuta</label>
          <Select className="input" value={currency} onChange={(e) => { setCurrency(e.target.value); setCashAccountId(""); }}>
            {currencies.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </div>
        <div className="field">
          <label>Narx turi</label>
          <Select className="input" value={priceType} onChange={(e) => setPriceType(e.target.value as "retail")}>
            <option value="retail">Chakana</option>
            <option value="wholesale">Ulgurji</option>
          </Select>
        </div>
        {currency !== baseCurrency && (
          <div className="field">
            <label>Kurs: 1 {currency} = ? {baseCurrency}</label>
            <input className="input" inputMode="decimal" value={rate} placeholder={rates[currency] ?? "kurs kiriting"} onChange={(e) => setRate(e.target.value)} />
          </div>
        )}
      </div>

      <div className="card flex flex-col gap-3">
        {lines.map((l, idx) => {
          const avail = l.productId ? stock[l.productId] ?? "0" : null;
          const over = avail !== null && n(l.quantity) > n(avail);
          return (
            <div key={l.key} className="grid grid-cols-12 items-end gap-2">
              <div className="field col-span-12 sm:col-span-5">
                {idx === 0 && <label>Tovar</label>}
                <ProductPicker
                  products={products}
                  value={l.productId}
                  onChange={(id) => {
                    const p = products.find((x) => x.id === id);
                    setLine(l.key, { productId: id, unitPrice: p ? defaultPrice(p) : l.unitPrice });
                  }}
                />
                {avail !== null && <span className={`text-xs ${over ? "text-red-600" : "text-slate-500"}`}>Omborda: {avail}</span>}
              </div>
              <div className="field col-span-4 sm:col-span-2">
                {idx === 0 && <label>Miqdor</label>}
                <input className={`input ${over ? "border-red-400" : ""}`} inputMode="decimal" required value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} />
              </div>
              <div className="field col-span-4 sm:col-span-2">
                {idx === 0 && <label>Narx ({currency})</label>}
                <input className="input" inputMode="decimal" required value={l.unitPrice} onChange={(e) => setLine(l.key, { unitPrice: e.target.value })} />
              </div>
              <div className="col-span-3 sm:col-span-2 pb-2 text-right text-sm tabular-nums">{show(n(l.quantity) * n(l.unitPrice))}</div>
              <div className="col-span-1">
                <button type="button" className="btn-secondary w-full px-0" disabled={lines.length === 1} onClick={() => setLines((xs) => xs.filter((x) => x.key !== l.key))} aria-label="O'chirish">×</button>
              </div>
            </div>
          );
        })}
        <div>
          <button type="button" className="btn-secondary" onClick={() => setLines((xs) => [...xs, { key: seq++, productId: "", quantity: "1", unitPrice: "" }])}>+ Tovar qo'shish</button>
        </div>
      </div>

      <div className="card grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="field">
          <label>Chegirma ({currency})</label>
          <input className="input" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} />
        </div>
        <div className="field">
          <label>To'landi ({currency})</label>
          <div className="flex gap-1">
            <input className="input" inputMode="decimal" value={paid} placeholder="0" onChange={(e) => setPaid(e.target.value)} />
            <button type="button" className="btn-secondary btn-sm whitespace-nowrap" onClick={() => setPaid(total.toFixed(2))}>To'liq</button>
          </div>
        </div>
        <div className="field">
          <label>Kassa</label>
          <Select className="input" value={cashAccountId || (accounts.length === 1 ? accounts[0]!.id : "")} onChange={(e) => setCashAccountId(e.target.value)}>
            {accounts.length !== 1 && <option value="">— tanlang —</option>}
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
          {!accounts.length && <span className="text-xs text-amber-700">{currency} valyutasidagi kassa yo'q</span>}
        </div>
        {debt > 0 && (
          <div className="field">
            <label>Qarzni qaytarish muddati</label>
            <input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
        )}
        <div className="field sm:col-span-2 lg:col-span-4">
          <label>Izoh</label>
          <input className="input" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm">
          <div>Jami: <b className="tabular-nums">{show(subtotal)}</b> {currency}</div>
          {n(discount) > 0 && <div>Chegirma: <span className="tabular-nums">−{show(n(discount))}</span></div>}
          <div className="text-lg">To'lanishi kerak: <b className="tabular-nums">{show(total)}</b> {currency}</div>
          {debt > 0 && <div className="text-red-700">Nasiyaga: <b className="tabular-nums">{show(debt)}</b> {currency}{!customerId && " — mijozni tanlang!"}</div>}
        </div>
        <button className="btn-primary px-8 py-3 text-base" disabled={pending}>{pending ? "Saqlanmoqda..." : "Sotuvni yakunlash"}</button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
