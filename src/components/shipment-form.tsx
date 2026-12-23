"use client";

import { Select } from "@/components/select";
import { useState, useTransition } from "react";
import type { ActionState } from "@/lib/action";
import { FormMessage } from "./action-form";
import { type PickProduct, ProductPicker } from "./product-picker";

type Currency = string;
interface Item { key: number; productId: string; quantity: string; unitPrice: string }
interface Cost { key: number; type: string; description: string; amount: string; currency: Currency; exchangeRate: string; supplierId: string }

export interface ShipmentFormInitial {
  supplierId: string;
  warehouseId: string;
  currency: string;
  allocationMethod: "by_value" | "by_quantity";
  orderDate: string | null;
  expectedDate: string | null;
  trackingInfo: string | null;
  notes: string | null;
  items: { productId: string; quantity: string; unitPrice: string }[];
  costs: { type: string; description: string | null; amount: string; currency: string; exchangeRate: string | null; supplierId: string | null }[];
}

const COST_TYPES: [string, string][] = [
  ["freight", "Transport"],
  ["customs_duty", "Bojxona to'lovi"],
  ["vat", "QQS"],
  ["broker", "Broker"],
  ["certification", "Sertifikatlash"],
  ["storage", "Saqlash"],
  ["other", "Boshqa"],
];

let seq = 1;
const trimZeros = (s: string) => (s.includes(".") ? s.replace(/\.?0+$/, "") : s);

export function ShipmentForm({
  suppliers,
  warehouses,
  products,
  currencies,
  initial,
  save,
}: {
  suppliers: { id: string; name: string; currency: string }[];
  warehouses: { id: string; name: string }[];
  products: PickProduct[];
  currencies: readonly string[];
  initial?: ShipmentFormInitial;
  save: (input: unknown) => Promise<ActionState>;
}) {
  const [head, setHead] = useState({
    supplierId: initial?.supplierId ?? "",
    warehouseId: initial?.warehouseId ?? warehouses[0]?.id ?? "",
    currency: initial?.currency ?? "USD",
    allocationMethod: initial?.allocationMethod ?? "by_value",
    orderDate: initial?.orderDate ?? "",
    expectedDate: initial?.expectedDate ?? "",
    trackingInfo: initial?.trackingInfo ?? "",
    notes: initial?.notes ?? "",
  });
  const [items, setItems] = useState<Item[]>(
    initial?.items.map((i) => ({ key: seq++, productId: i.productId, quantity: trimZeros(i.quantity), unitPrice: trimZeros(i.unitPrice) })) ?? [
      { key: seq++, productId: "", quantity: "", unitPrice: "" },
    ],
  );
  const [costs, setCosts] = useState<Cost[]>(
    initial?.costs.map((c) => ({
      key: seq++,
      type: c.type,
      description: c.description ?? "",
      amount: trimZeros(c.amount),
      currency: c.currency,
      exchangeRate: c.exchangeRate ? trimZeros(c.exchangeRate) : "",
      supplierId: c.supplierId ?? "",
    })) ?? [],
  );
  const [state, setState] = useState<ActionState>(null);
  const [pending, start] = useTransition();

  const goodsTotal = items.reduce((acc, i) => acc + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0);
  const setItem = (key: number, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const setCost = (key: number, patch: Partial<Cost>) => setCosts((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (items.some((i) => !i.productId)) {
      setState({ ok: false, error: "Har bir qatorda tovarni ro'yxatdan tanlang" });
      return;
    }
    start(async () => {
      const res = await save({
        ...head,
        orderDate: head.orderDate || null,
        expectedDate: head.expectedDate || null,
        trackingInfo: head.trackingInfo || null,
        notes: head.notes || null,
        items: items.map(({ productId, quantity, unitPrice }) => ({ productId, quantity, unitPrice })),
        costs: costs.map((c) => ({
          type: c.type,
          description: c.description || null,
          amount: c.amount,
          currency: c.currency,
          exchangeRate: c.exchangeRate || null,
          supplierId: c.supplierId || null,
        })),
      });
      setState(res);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div className="card grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="field sm:col-span-2">
          <label>Ta'minotchi (xorijiy zavod/firma)</label>
          <Select
            className="input"
            required
            value={head.supplierId}
            onChange={(e) => {
              const s = suppliers.find((x) => x.id === e.target.value);
              setHead({ ...head, supplierId: e.target.value, currency: s?.currency ?? head.currency });
            }}
          >
            <option value="">— tanlang —</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.currency})</option>)}
          </Select>
        </div>
        <div className="field">
          <label>Qabul qilinadigan ombor</label>
          <Select className="input" required value={head.warehouseId} onChange={(e) => setHead({ ...head, warehouseId: e.target.value })}>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        </div>
        <div className="field">
          <label>Narxlar valyutasi</label>
          <Select className="input" value={head.currency} onChange={(e) => setHead({ ...head, currency: e.target.value })}>
            {currencies.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </div>
        <div className="field">
          <label>Buyurtma sanasi</label>
          <input type="date" className="input" value={head.orderDate} onChange={(e) => setHead({ ...head, orderDate: e.target.value })} />
        </div>
        <div className="field">
          <label>Kutilayotgan sana</label>
          <input type="date" className="input" value={head.expectedDate} onChange={(e) => setHead({ ...head, expectedDate: e.target.value })} />
        </div>
        <div className="field sm:col-span-2">
          <label>Yuk ma'lumoti (konteyner, fura raqami)</label>
          <input className="input" maxLength={500} value={head.trackingInfo} onChange={(e) => setHead({ ...head, trackingInfo: e.target.value })} />
        </div>
        <div className="field sm:col-span-2 lg:col-span-4">
          <label>Izoh</label>
          <input className="input" maxLength={1000} value={head.notes} onChange={(e) => setHead({ ...head, notes: e.target.value })} />
        </div>
      </div>

      <div className="card flex flex-col gap-3">
        <h2>Tovarlar</h2>
        {items.map((i, idx) => (
          <div key={i.key} className="grid grid-cols-12 items-end gap-2">
            <div className="field col-span-12 sm:col-span-6">
              {idx === 0 && <label>Tovar</label>}
              <ProductPicker products={products} value={i.productId} onChange={(id) => setItem(i.key, { productId: id })} />
            </div>
            <div className="field col-span-5 sm:col-span-2">
              {idx === 0 && <label>Miqdor</label>}
              <input className="input" inputMode="decimal" required value={i.quantity} onChange={(e) => setItem(i.key, { quantity: e.target.value })} />
            </div>
            <div className="field col-span-5 sm:col-span-3">
              {idx === 0 && <label>Narx ({head.currency})</label>}
              <input className="input" inputMode="decimal" required value={i.unitPrice} onChange={(e) => setItem(i.key, { unitPrice: e.target.value })} />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <button type="button" className="btn-secondary w-full" disabled={items.length === 1} onClick={() => setItems((xs) => xs.filter((x) => x.key !== i.key))} aria-label="O'chirish">×</button>
            </div>
          </div>
        ))}
        <div className="flex items-center justify-between">
          <button type="button" className="btn-secondary" onClick={() => setItems((xs) => [...xs, { key: seq++, productId: "", quantity: "", unitPrice: "" }])}>+ Tovar qo'shish</button>
          <span className="font-medium tabular-nums">Jami: {goodsTotal.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} {head.currency}</span>
        </div>
      </div>

      <div className="card flex flex-col gap-3">
        <h2>Qo'shimcha xarajatlar (tannarxga qo'shiladi)</h2>
        <p className="muted">Transport, bojxona, broker va boshqa xarajatlar tovarlarga avtomatik taqsimlanadi.</p>
        {costs.map((c) => (
          <div key={c.key} className="grid grid-cols-12 items-end gap-2 border-b border-slate-100 pb-3">
            <div className="field col-span-6 sm:col-span-2">
              <label>Turi</label>
              <Select className="input" value={c.type} onChange={(e) => setCost(c.key, { type: e.target.value })}>
                {COST_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </div>
            <div className="field col-span-6 sm:col-span-2">
              <label>Summa</label>
              <input className="input" inputMode="decimal" required value={c.amount} onChange={(e) => setCost(c.key, { amount: e.target.value })} />
            </div>
            <div className="field col-span-4 sm:col-span-1">
              <label>Valyuta</label>
              <Select className="input" value={c.currency} onChange={(e) => setCost(c.key, { currency: e.target.value })}>
                {currencies.map((x) => <option key={x}>{x}</option>)}
              </Select>
            </div>
            <div className="field col-span-8 sm:col-span-3">
              <label>Kimga to'lanadi (qarz yoziladi)</label>
              <Select className="input" value={c.supplierId} onChange={(e) => setCost(c.key, { supplierId: e.target.value })}>
                <option value="">— alohida to'lanadi —</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </div>
            <div className="field col-span-10 sm:col-span-3">
              <label>Izoh</label>
              <input className="input" maxLength={200} value={c.description} onChange={(e) => setCost(c.key, { description: e.target.value })} />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <button type="button" className="btn-secondary w-full" onClick={() => setCosts((xs) => xs.filter((x) => x.key !== c.key))} aria-label="O'chirish">×</button>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="btn-secondary" onClick={() => setCosts((xs) => [...xs, { key: seq++, type: "freight", description: "", amount: "", currency: head.currency, exchangeRate: "", supplierId: "" }])}>
            + Xarajat qo'shish
          </button>
          <label className="flex items-center gap-2 text-sm">
            Taqsimlash:
            <Select className="input w-auto" value={head.allocationMethod} onChange={(e) => setHead({ ...head, allocationMethod: e.target.value as "by_value" })}>
              <option value="by_value">tovar qiymatiga qarab</option>
              <option value="by_quantity">tovar miqdoriga qarab</option>
            </Select>
          </label>
        </div>
      </div>

      <FormMessage state={state} />
      <div>
        <button className="btn-primary" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
      </div>
    </form>
  );
}
