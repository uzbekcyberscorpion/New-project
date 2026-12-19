import { z } from "zod";
import { D } from "./money";
import { invalid } from "./errors";

export const CURRENCIES = ["UZS", "USD", "CNY", "EUR", "RUB", "TRY", "AED", "KZT"] as const;
export const currencySchema = z.enum(CURRENCIES, { error: "Noto'g'ri valyuta" });
export type Currency = (typeof CURRENCIES)[number];

export const uuidSchema = z.uuid({ error: "Noto'g'ri identifikator" });

function decimalString(opts: { min?: string; positive?: boolean; maxDp: number; label: string }) {
  return z
    .union([z.string(), z.number()])
    .transform((v, ctx) => {
      const s = String(v).trim().replace(/\s+/g, "").replace(",", ".");
      if (!/^-?\d+(\.\d+)?$/.test(s)) {
        ctx.addIssue({ code: "custom", message: `${opts.label}: son kiriting` });
        return z.NEVER;
      }
      const d = new D(s);
      if (d.decimalPlaces() > opts.maxDp) {
        ctx.addIssue({ code: "custom", message: `${opts.label}: ko'pi bilan ${opts.maxDp} xona kasr` });
        return z.NEVER;
      }
      if (opts.positive && !d.greaterThan(0)) {
        ctx.addIssue({ code: "custom", message: `${opts.label}: noldan katta bo'lishi kerak` });
        return z.NEVER;
      }
      if (opts.min !== undefined && d.lessThan(opts.min)) {
        ctx.addIssue({ code: "custom", message: `${opts.label}: manfiy bo'lishi mumkin emas` });
        return z.NEVER;
      }
      if (d.abs().greaterThan("1e15")) {
        ctx.addIssue({ code: "custom", message: `${opts.label}: juda katta son` });
        return z.NEVER;
      }
      return d.toFixed();
    });
}

export const moneySchema = (label = "Summa") => decimalString({ min: "0", maxDp: 2, label });
export const positiveMoneySchema = (label = "Summa") => decimalString({ positive: true, maxDp: 2, label });
export const qtySchema = (label = "Miqdor") => decimalString({ positive: true, maxDp: 3, label });
export const signedQtySchema = (label = "Miqdor") => decimalString({ maxDp: 3, label });
export const unitPriceSchema = (label = "Narx") => decimalString({ min: "0", maxDp: 6, label });
export const rateSchema = (label = "Kurs") => decimalString({ positive: true, maxDp: 6, label });

export const nameSchema = (label = "Nomi") =>
  z
    .string({ error: `${label} kiritilmagan` })
    .trim()
    .min(1, `${label} kiritilmagan`)
    .max(200, `${label} juda uzun`);

export const optionalText = (max = 1000) =>
  z
    .string()
    .trim()
    .max(max, "Matn juda uzun")
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const dateSchema = z.iso.date({ error: "Sana noto'g'ri (YYYY-MM-DD)" });

/** Zod bilan tekshiradi va birinchi xatoni o'zbekcha xabar sifatida qaytaradi. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const r = schema.safeParse(input);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw invalid(issue?.message ?? "Ma'lumotlar noto'g'ri");
  }
  return r.data;
}
