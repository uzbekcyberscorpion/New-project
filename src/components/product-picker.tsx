"use client";

import { useId, useState } from "react";

export interface PickProduct {
  id: string;
  sku: string;
  name: string;
  unit: string;
  barcode?: string | null;
}

const label = (p: PickProduct) => `${p.name} [${p.sku}]`;

/**
 * Tovar tanlash: nomi, artikul yoki shtrix-kod bo'yicha yozib qidiriladi.
 * Shtrix-kod skaneri kiritgan kod ham darhol taniladi.
 */
export function ProductPicker({ products, value, onChange }: { products: PickProduct[]; value: string; onChange: (id: string) => void }) {
  const listId = useId();
  const current = products.find((p) => p.id === value);
  const [text, setText] = useState(current ? label(current) : "");
  return (
    <>
      <input
        className={`input ${text && !value ? "border-amber-400" : ""}`}
        list={listId}
        value={text}
        placeholder="Tovar nomi, artikul yoki shtrix-kod"
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          const q = t.trim().toLowerCase();
          const match =
            products.find((p) => label(p).toLowerCase() === q) ??
            products.find((p) => p.barcode && p.barcode.toLowerCase() === q) ??
            products.find((p) => p.sku.toLowerCase() === q);
          if (match) setText(label(match));
          onChange(match?.id ?? "");
        }}
      />
      <datalist id={listId}>
        {products.map((p) => <option key={p.id} value={label(p)} />)}
      </datalist>
    </>
  );
}
