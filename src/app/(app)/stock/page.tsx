import { Select } from "@/components/select";
import Link from "next/link";
import { StockDocForm } from "@/components/stock-doc-form";
import { Empty, PageHeader, TableWrap } from "@/components/ui";
import { money, qty } from "@/lib/format";
import { loadPickers } from "@/lib/form-data";
import { found } from "@/lib/found";
import { requireUser } from "@/lib/session";
import { getStock } from "@/server/inventory";
import { can } from "@/server/permissions";
import { stockDocAction } from "./actions";

export default async function StockPage({ searchParams }: { searchParams: Promise<{ w?: string; low?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [rows, p] = await Promise.all([found(getStock(user.ctx, { warehouseId: sp.w || undefined, lowOnly: sp.low === "1" })), loadPickers(user.ctx)]);
  const showValue = rows.some((r) => r.value !== null);
  const total = rows.reduce((a, r) => a + Number(r.value ?? 0), 0);
  const canAdjust = can(user.ctx.role, "stock.adjust");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Ombor qoldiqlari" />
      <form className="flex flex-wrap items-center gap-2">
        <Select name="w" defaultValue={sp.w ?? ""} className="input w-auto">
          <option value="">Barcha omborlar</option>
          {p.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="low" value="1" defaultChecked={sp.low === "1"} /> Faqat kam qolganlar</label>
        <button className="btn-secondary">Ko'rsatish</button>
      </form>
      <TableWrap>
        {rows.length ? (
          <table className="table">
            <thead><tr><th>Artikul</th><th>Tovar</th><th className="num">Qoldiq</th><th className="num">Minimum</th>{showValue && <th className="num">Qiymati (tannarx)</th>}</tr></thead>
            <tbody>
              {rows.map((r) => {
                const low = Number(r.quantity) <= Number(r.minStock);
                return (
                  <tr key={r.productId}>
                    <td className="whitespace-nowrap">{r.sku}</td>
                    <td><Link className="link" href={`/products/${r.productId}`}>{r.name}</Link></td>
                    <td className={`num ${low ? "font-medium text-red-700" : ""}`}>{qty(r.quantity)} {r.unit}</td>
                    <td className="num">{qty(r.minStock)}</td>
                    {showValue && <td className="num">{money(r.value)}</td>}
                  </tr>
                );
              })}
              {showValue && <tr><td colSpan={4} className="font-semibold">Jami</td><td className="num font-semibold">{money(total.toFixed(2), user.ctx.baseCurrency)}</td></tr>}
            </tbody>
          </table>
        ) : <Empty>Tovarlar yo'q</Empty>}
      </TableWrap>
      {canAdjust && (
        <>
          <details className="card">
            <summary className="cursor-pointer font-medium">Inventarizatsiya (sanoq natijasini kiritish)</summary>
            <p className="muted my-3">Omborda haqiqatda sanalgan miqdorni kiriting. Farq avtomatik hisoblanib, kamomad yoki ortiqcha sifatida yoziladi.</p>
            <StockDocForm mode="adjust" products={p.products} warehouses={p.warehouses} save={stockDocAction as never} />
          </details>
          {p.warehouses.length > 1 && (
            <details className="card">
              <summary className="cursor-pointer font-medium">Omborlar orasida ko'chirish</summary>
              <div className="mt-3"><StockDocForm mode="transfer" products={p.products} warehouses={p.warehouses} save={stockDocAction as never} /></div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
