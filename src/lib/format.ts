import Decimal from "decimal.js";

/** Sonni o'qish oson ko'rinishda chiqaradi: 1 234 567.89 (to'g'ri yaxlitlab). */
export function fmt(value: string | number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || value === "") return "—";
  let d: Decimal;
  try {
    d = new Decimal(value);
  } catch {
    return String(value);
  }
  const s = d.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toFixed(decimals);
  const neg = s.startsWith("-") && !/^-0(\.0+)?$/.test(s);
  const [intPart, frac = ""] = s.replace(/^-/, "").split(".");
  const grouped = (intPart ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const f = /^0*$/.test(frac) ? "" : frac;
  return `${neg ? "-" : ""}${grouped}${f ? "." + f : ""}`;
}

export const money = (v: string | number | null | undefined, currency?: string) =>
  v === null || v === undefined ? "—" : `${fmt(v, 2)}${currency ? " " + currency : ""}`;

export const qty = (v: string | number | null | undefined) => fmt(v, 3);

export function dt(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const x = typeof d === "string" ? new Date(d) : d;
  return x.toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function day(d: Date | string | null | undefined): string {
  if (!d) return "—";
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, dd] = d.split("-");
    return `${dd}.${m}.${y}`;
  }
  const x = typeof d === "string" ? new Date(d) : d;
  return x.toLocaleDateString("uz-UZ", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" });
}

export const today = () => new Date().toISOString().slice(0, 10);
