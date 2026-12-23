"use client";

import { Select } from "@/components/select";
import { useState, useTransition } from "react";
import type { ActionState } from "@/lib/action";
import { FormMessage } from "./action-form";
import { type PickProduct, ProductPicker } from "./product-picker";

interface Line { key: number; productId: string; qty: string; unitCost: string }
let seq = 1;

export function StockDocForm({
  mode,
  products,
  warehouses,
  save,
}: {
  mode: "adjust" | "transfer";
  products: PickProduct[];
  warehouses: { id: string; name: string }[];
  save: (input: unknown) => Promise<ActionState>;
}) {
  const [from, setFrom] = useState(warehouses[0]?.id ?? "");
  const [to, setTo] = useState(warehouses[1]?.id ?? "");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<Line[]>([{ key: seq++, productId: "", qty: "", unitCost: "" }]);
  const [state, setState] = useState<ActionState>(null);
  const [pending, start] = useTransition();
  const setLine = (key: number, patch: Partial<Line>) => setLines((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lines.some((l) => !l.productId)) return setState({ ok: false, error: "Har bir qatorda tovarni tanlang" });
    start(async () => {
      const res = await save(
        mode === "adjust"
          ? { mode, warehouseId: from, reason: reason || null, lines: lines.map((l) => ({ productId: l.productId, countedQty: l.qty, unitCost: l.unitCost || null })) }
          : { mode, fromWarehouseId: from, toWarehouseId: to, reason: reason || null, lines: lines.map((l) => ({ productId: l.productId, quantity: l.qty })) },
      );
      setState(res);
      if (res?.ok) setLines([{ key: seq++, productId: "", qty: "", unitCost: "" }]);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="field">
          <label>{mode === "adjust" ? "Ombor" : "Qaysi ombordan"}</label>
          <Select className="input" value={from} onChange={(e) => setFrom(e.target.value)}>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        </div>
        {mode === "transfer" && (
          <div className="field">
            <label>Qaysi omborga</label>
            <Select className="input" value={to} onChange={(e) => setTo(e.target.value)}>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </div>
        )}
        <div className="field">
          <label>Sabab / izoh</label>
          <input className="input" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>
      {lines.map((l, idx) => (
        <div key={l.key} className="grid grid-cols-12 items-end gap-2">
          <div className="field col-span-12 sm:col-span-6">
            {idx === 0 && <label>Tovar</label>}
            <ProductPicker products={products} value={l.productId} onChange={(id) => setLine(l.key, { productId: id })} />
          </div>
          <div className="field col-span-5 sm:col-span-2">
            {idx === 0 && <label>{mode === "adjust" ? "Sanalgan miqdor" : "Miqdor"}</label>}
            <input className="input" inputMode="decimal" required value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} />
          </div>
          {mode === "adjust" && (
            <div className="field col-span-5 sm:col-span-3">
              {idx === 0 && <label>Tannarx (ortiqcha chiqsa)</label>}
              <input className="input" inputMode="decimal" placeholder="oxirgi tannarx" value={l.unitCost} onChange={(e) => setLine(l.key, { unitCost: e.target.value })} />
            </div>
          )}
          <div className="col-span-2 sm:col-span-1">
            <button type="button" className="btn-secondary w-full" disabled={lines.length === 1} onClick={() => setLines((xs) => xs.filter((x) => x.key !== l.key))}>×</button>
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <button type="button" className="btn-secondary" onClick={() => setLines((xs) => [...xs, { key: seq++, productId: "", qty: "", unitCost: "" }])}>+ Qator</button>
        <button className="btn-primary" disabled={pending}>{pending ? "Saqlanmoqda..." : mode === "adjust" ? "Inventarizatsiyani saqlash" : "Ko'chirish"}</button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
