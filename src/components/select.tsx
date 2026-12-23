"use client";

import { Children, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Icon } from "./icons";

interface Opt {
  value: string;
  label: string;
  disabled?: boolean;
}

/** React <option> elementidan matnni yig'adi ({c.name}{" · "}{c.phone} kabi qismlar ham). */
function textOf(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: React.ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

function readOptions(children: React.ReactNode): Opt[] {
  const out: Opt[] = [];
  Children.toArray(children).forEach((ch) => {
    if (!isValidElement<{ value?: string | number; children?: React.ReactNode; disabled?: boolean }>(ch) || ch.type !== "option") return;
    const label = textOf(ch.props.children);
    out.push({ value: ch.props.value === undefined ? label : String(ch.props.value), label, disabled: ch.props.disabled });
  });
  return out;
}

export interface SelectProps {
  children: React.ReactNode;
  name?: string;
  id?: string;
  value?: string;
  defaultValue?: string;
  /** Oddiy <select> bilan bir xil shakl: e.target.value */
  onChange?: (e: { target: { value: string } }) => void;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  /** Ro'yxat sarlavhasi (telefondagi panelda ko'rinadi) */
  title?: string;
}

/**
 * Ilova dizaynidagi tanlash maydoni. Oddiy <select> o'rnini bosadi:
 * - telefonda pastdan chiqadigan panel, kompyuterda maydon ostidagi ro'yxat;
 * - ko'p variant bo'lsa qidiruv maydoni;
 * - klaviatura: ↑ ↓ Enter Esc, harf bosilsa shu harfga o'tadi;
 * - forma bilan ishlashi uchun ichida yashirin haqiqiy <select> bor (name, required, reset).
 */
export function Select({ children, name, id, value, defaultValue, onChange, className = "input", required, disabled, title }: SelectProps) {
  const options = useMemo(() => readOptions(children), [children]);
  const controlled = value !== undefined;
  const initial = defaultValue ?? options.find((o) => !o.disabled)?.value ?? "";
  const [inner, setInner] = useState(initial);
  const current = controlled ? value : inner;
  const selected = options.find((o) => o.value === current);

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState("");
  const [autoTitle, setAutoTitle] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const nativeRef = useRef<HTMLSelectElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const autoId = useId();
  const listId = `${autoId}-list`;
  const searchable = options.length > 8;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const choose = useCallback(
    (v: string) => {
      if (!controlled) setInner(v);
      if (v !== current) onChange?.({ target: { value: v } });
      setOpen(false);
      setQuery("");
      buttonRef.current?.focus();
    },
    [controlled, current, onChange],
  );

  // Forma tozalanganda (reset) boshlang'ich qiymatga qaytish
  useEffect(() => {
    const form = nativeRef.current?.form;
    if (!form || controlled) return;
    const onReset = () => setInner(initial);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [controlled, initial]);

  useEffect(() => {
    if (!open) return;
    // Panel sarlavhasi: maydon yonidagi yorliq matni
    setAutoTitle(rootRef.current?.closest(".field, label")?.querySelector("label")?.textContent?.trim() || rootRef.current?.closest("label")?.textContent?.trim() || null);
    const idx = Math.max(0, shown.findIndex((o) => o.value === current));
    setActive(idx);
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    const small = window.matchMedia("(max-width: 639px)").matches;
    if (small) document.body.style.overflow = "hidden";
    if (searchable && !small) requestAnimationFrame(() => searchRef.current?.focus());
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.body.style.overflow = "";
    };
    // shown/current faqat ochilgan paytdagisi kerak
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const move = (dir: 1 | -1) => {
    if (!shown.length) return;
    let i = active;
    for (let n = 0; n < shown.length; n++) {
      i = (i + dir + shown.length) % shown.length;
      if (!shown[i]!.disabled) break;
    }
    setActive(i);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const o = shown[active];
      if (o && !o.disabled) choose(o.value);
    } else if (e.key === "Escape") { e.preventDefault(); setOpen(false); buttonRef.current?.focus(); }
    else if (e.key === "Tab") setOpen(false);
    else if (!searchable && e.key.length === 1) {
      const k = e.key.toLowerCase();
      const i = shown.findIndex((o, j) => j > active && o.label.toLowerCase().startsWith(k));
      const j = i >= 0 ? i : shown.findIndex((o) => o.label.toLowerCase().startsWith(k));
      if (j >= 0) setActive(j);
    }
  };

  return (
    <div ref={rootRef} className="relative" onKeyDown={onKey}>
      {/* Forma uchun yashirin haqiqiy maydon: nom, majburiylik, reset va avtomatik testlar shu orqali ishlaydi */}
      <select
        ref={nativeRef}
        name={name}
        required={required}
        disabled={disabled}
        value={current}
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0"
        onChange={(e) => choose(e.target.value)}
        onInvalid={() => buttonRef.current?.focus()}
      >
        {!selected && <option value={current}>{current}</option>}
        {options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
      </select>

      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`${className} flex items-center justify-between gap-2 ${open ? "border-blue-500 ring-4 ring-blue-100" : ""}`}
      >
        <span className={`truncate ${selected ? "" : "text-slate-400"}`}>{selected?.label || "— tanlang —"}</span>
        <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? "rotate-180 text-blue-600" : ""}`} aria-hidden="true">
          <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <>
          <button type="button" tabIndex={-1} aria-label="Yopish" className="fixed inset-0 z-40 bg-ink-900/40 sm:hidden" onClick={() => setOpen(false)} />
          <div className="menu-panel anim-sheet fixed inset-x-0 bottom-0 max-h-[75vh] rounded-t-3xl pb-[env(safe-area-inset-bottom)] sm:absolute sm:inset-x-0 sm:bottom-auto sm:top-full sm:mt-1.5 sm:max-h-none sm:min-w-56 sm:rounded-xl sm:pb-0">
            <div className="flex items-center justify-between px-4 pb-2 pt-3 sm:hidden">
              <span className="text-base font-bold text-slate-900">{title ?? autoTitle ?? "Tanlang"}</span>
              <button type="button" onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-600" aria-label="Yopish">
                <Icon name="close" className="h-4 w-4" />
              </button>
            </div>
            {searchable && (
              <div className="border-b border-slate-100 p-2">
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                  placeholder="Qidirish…"
                  className="w-full rounded-lg bg-slate-100 px-3 py-2 outline-none focus:ring-2 focus:ring-blue-200"
                  aria-label="Ro'yxatdan qidirish"
                />
              </div>
            )}
            <ul ref={listRef} id={listId} role="listbox" className="max-h-[60vh] overflow-y-auto overscroll-contain py-1 sm:max-h-72">
              {shown.map((o, i) => {
                const isSel = o.value === current;
                return (
                  <li
                    key={o.value}
                    role="option"
                    aria-selected={isSel}
                    aria-disabled={o.disabled || undefined}
                    data-index={i}
                    data-active={i === active}
                    className={`menu-item ${o.disabled ? "cursor-not-allowed opacity-40" : ""}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => !o.disabled && choose(o.value)}
                  >
                    <span className="min-w-0 flex-1 truncate">{o.label || "—"}</span>
                    {isSel && (
                      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true">
                        <path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </li>
                );
              })}
              {!shown.length && <li className="px-4 py-6 text-center text-sm text-slate-500">Hech narsa topilmadi</li>}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
