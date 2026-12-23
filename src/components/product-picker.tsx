"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface PickProduct {
  id: string;
  sku: string;
  name: string;
  unit: string;
  barcode?: string | null;
}

const label = (p: PickProduct) => `${p.name} [${p.sku}]`;
const LIMIT = 50;

/** Aniq moslik: to'liq nom [artikul], shtrix-kod yoki artikul (skaner kiritganda darhol tanlanadi). */
function exact(products: PickProduct[], text: string) {
  const q = text.trim().toLowerCase();
  if (!q) return undefined;
  return (
    products.find((p) => label(p).toLowerCase() === q) ??
    products.find((p) => p.barcode && p.barcode.toLowerCase() === q) ??
    products.find((p) => p.sku.toLowerCase() === q)
  );
}

/**
 * Tovar tanlash: nomi, artikul yoki shtrix-kod bo'yicha yozib qidiriladi.
 * Ro'yxat ilova dizaynida chiqadi; ↑ ↓ Enter Esc bilan ham boshqariladi.
 */
export function ProductPicker({ products, value, onChange }: { products: PickProduct[]; value: string; onChange: (id: string) => void }) {
  const current = products.find((p) => p.id === value);
  const [text, setText] = useState(current ? label(current) : "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  // Tashqaridan tozalansa (forma qayta boshlansa) matn ham tozalanadi
  useEffect(() => {
    if (!value && current === undefined) return;
    if (current && text !== label(current)) setText(label(current));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const matches = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (current && text === label(current)) return products.slice(0, LIMIT);
    if (!q) return products.slice(0, LIMIT);
    const words = q.split(/\s+/);
    return products
      .filter((p) => {
        const hay = `${p.name} ${p.sku} ${p.barcode ?? ""}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .slice(0, LIMIT);
  }, [products, text, current]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const pick = (p: PickProduct) => {
    setText(label(p));
    onChange(p.id);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <div className="relative">
        <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true">
          <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          className={`input pl-9 ${text && !value ? "border-amber-400" : ""}`}
          value={text}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder="Tovar nomi, artikul yoki shtrix-kod"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            const t = e.target.value;
            setText(t);
            setActive(0);
            const match = exact(products, t);
            if (match) {
              setText(label(match));
              setOpen(false);
            } else setOpen(true);
            onChange(match?.id ?? "");
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, matches.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter" && open && matches[active]) { e.preventDefault(); pick(matches[active]!); }
            else if (e.key === "Escape" || e.key === "Tab") setOpen(false);
          }}
        />
      </div>
      {open && (
        <ul ref={listRef} id={listId} role="listbox" className="menu-panel anim-sheet absolute inset-x-0 top-full mt-1.5 max-h-72 overflow-y-auto overscroll-contain rounded-xl py-1">
          {matches.map((p, i) => (
            <li
              key={p.id}
              role="option"
              aria-selected={p.id === value}
              data-index={i}
              data-active={i === active}
              className="menu-item"
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-100 text-xs font-bold uppercase text-blue-700">{p.name.trim().charAt(0) || "?"}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{p.name}</span>
                <span className="block truncate text-xs font-normal text-slate-500">{p.sku}{p.barcode ? ` · ${p.barcode}` : ""} · {p.unit}</span>
              </span>
            </li>
          ))}
          {!matches.length && <li className="px-4 py-6 text-center text-sm text-slate-500">Bunday tovar topilmadi</li>}
        </ul>
      )}
    </div>
  );
}
