import Decimal from "decimal.js";

/**
 * Barcha pul va miqdor hisoblari Decimal orqali bajariladi (JavaScript `number`
 * kasr xatolariga yo'l qo'ymaslik uchun). Bazaga satr ko'rinishida yoziladi.
 */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;

export const ZERO = new D(0);

export function dec(v: Decimal.Value | null | undefined): Dec {
  if (v === null || v === undefined || v === "") return ZERO;
  return new D(v);
}

/** Pul: 2 xona aniqlikda */
export const toMoney = (v: Decimal.Value) => new D(v).toDecimalPlaces(2).toFixed(2);
/** Miqdor: 3 xona */
export const toQty = (v: Decimal.Value) => new D(v).toDecimalPlaces(3).toFixed(3);
/** Bir birlik tannarxi va kurs: 6 xona */
export const toUnit = (v: Decimal.Value) => new D(v).toDecimalPlaces(6).toFixed(6);

export function sum(values: Decimal.Value[]): Dec {
  return values.reduce<Dec>((acc, v) => acc.plus(v), ZERO);
}

/**
 * Umumiy summani og'irliklar bo'yicha taqsimlaydi va natijalar yig'indisi
 * aynan `total`ga teng bo'lishini kafolatlaydi (eng katta qoldiq usuli, 0.01 aniqlikda).
 */
export function allocate(total: Decimal.Value, weights: Decimal.Value[]): Dec[] {
  const totalCents = new D(total).times(100).toDecimalPlaces(0);
  const ws = weights.map((w) => new D(w));
  if (ws.some((w) => w.isNegative())) throw new Error("Og'irlik manfiy bo'lishi mumkin emas");
  const wSum = sum(ws);
  if (ws.length === 0) return [];
  if (wSum.isZero()) {
    // Og'irliklar nol bo'lsa: teng taqsimlash
    return allocate(total, ws.map(() => 1));
  }
  const raw = ws.map((w) => totalCents.times(w).div(wSum));
  const floors = raw.map((r) => r.floor());
  let remainder = totalCents.minus(sum(floors)).toNumber();
  const order = raw
    .map((r, i) => ({ i, frac: r.minus(r.floor()) }))
    .sort((a, b) => b.frac.comparedTo(a.frac) || a.i - b.i);
  const cents = [...floors];
  for (let k = 0; remainder > 0; k = (k + 1) % order.length, remainder--) {
    const idx = order[k]!.i;
    cents[idx] = cents[idx]!.plus(1);
  }
  return cents.map((c) => c.div(100));
}
