import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Empty, PageHeader, Stat, TableWrap } from "@/components/ui";
import { money, qty, day } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { can } from "@/server/permissions";
import { getDashboard } from "@/server/reports";
import { SHIPMENT_STATUS_LABELS } from "@/server/shipments";

export default async function DashboardPage() {
  const user = await requireUser();
  if (!can(user.ctx.role, "reports.view")) redirect(can(user.ctx.role, "sales.create") ? "/sales/new" : "/stock");
  const d = await getDashboard(user.ctx);
  const b = d.baseCurrency;
  const totals = (rows: { currency: string; amount: string }[]) =>
    rows.length ? rows.map((r) => <div key={r.currency}>{money(r.amount, r.currency)}</div>) : "0";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Bosh sahifa" />

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {d.monthNetProfit !== null ? (
          <Stat variant="hero" label="Shu oy sof foyda" value={money(d.monthNetProfit, b)} hint={d.monthExpenses.missingRates.length ? `Kurs kiritilmagan: ${d.monthExpenses.missingRates.join(", ")}` : `Savdo ${money(d.monthSales.revenue, b)} · xarajat ${money(d.monthExpenses.totalBase, b)}`} />
        ) : (
          <Stat variant="hero" label="Shu oy savdo" value={money(d.monthSales.revenue, b)} hint={`${d.monthSales.count} ta sotuv`} />
        )}
        <Stat label="Bugungi savdo" value={money(d.todaySales.revenue, b)} hint={`${d.todaySales.count} ta sotuv${d.todaySales.grossProfit !== null ? ` · foyda ${money(d.todaySales.grossProfit, b)}` : ""}`} />
        {d.monthSales.grossProfit !== null && (
          <Stat label="Shu oy yalpi foyda" value={money(d.monthSales.grossProfit, b)} hint={`Xarajatlar: ${money(d.monthExpenses.totalBase, b)}`} />
        )}

        <Stat label="Mijozlar qarzi (bizga)" value={totals(d.receivables.totals)} tone={d.receivables.totals.length ? "red" : undefined} />
        <Stat label="Ta'minotchilarga qarzimiz" value={totals(d.payables.totals)} hint={d.payables.advances.length ? <>Avans: {d.payables.advances.map((a) => money(a.amount, a.currency)).join(", ")}</> : undefined} />
        {d.stockValue !== null && <Stat label="Ombordagi tovar (tannarxda)" value={money(d.stockValue, b)} />}
        <Stat label="Kam qolgan tovarlar" value={d.lowStockCount} tone={d.lowStockCount ? "red" : undefined} />
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div>
          <h2 className="mb-2">Kassa va hisoblar</h2>
          <TableWrap>
            {d.cash.length ? (
              <table className="table">
                <tbody>
                  {d.cash.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td className="num font-medium">{money(c.balance, c.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty />}
          </TableWrap>
        </div>

        <div>
          <h2 className="mb-2">Yo'ldagi partiyalar</h2>
          <TableWrap>
            {d.inTransit.length ? (
              <table className="table">
                <thead><tr><th>Partiya</th><th>Ta'minotchi</th><th>Holat</th><th>Kutilmoqda</th><th className="num">Summa</th></tr></thead>
                <tbody>
                  {d.inTransit.map((s) => (
                    <tr key={s.id}>
                      <td><Link className="link" href={`/shipments/${s.id}`}>{s.number}</Link></td>
                      <td>{s.supplierName}</td>
                      <td><Badge tone="blue">{SHIPMENT_STATUS_LABELS[s.status]}</Badge></td>
                      <td>{day(s.expectedDate)}</td>
                      <td className="num">{money(s.goodsTotal, s.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty>Yo'lda partiya yo'q</Empty>}
          </TableWrap>
        </div>

        <div>
          <h2 className="mb-2">Eng katta qarzdor mijozlar</h2>
          <TableWrap>
            {d.receivables.top.length ? (
              <table className="table">
                <tbody>
                  {d.receivables.top.map((r) => (
                    <tr key={r.partyId + r.currency}>
                      <td><Link className="link" href={`/customers/${r.partyId}`}>{r.name}</Link><div className="text-xs text-slate-500">{r.phone}</div></td>
                      <td className="num font-medium text-red-700">{money(r.balance, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty>Qarzdor mijozlar yo'q</Empty>}
          </TableWrap>
        </div>

        <div>
          <h2 className="mb-2">Kam qolgan tovarlar</h2>
          <TableWrap>
            {d.lowStock.length ? (
              <table className="table">
                <thead><tr><th>Tovar</th><th className="num">Qoldiq</th><th className="num">Minimum</th></tr></thead>
                <tbody>
                  {d.lowStock.map((s) => (
                    <tr key={s.productId}>
                      <td><Link className="link" href={`/products/${s.productId}`}>{s.name}</Link></td>
                      <td className="num text-red-700">{qty(s.quantity)} {s.unit}</td>
                      <td className="num">{qty(s.minStock)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty>Hammasi yetarli</Empty>}
          </TableWrap>
        </div>
      </section>
    </div>
  );
}
