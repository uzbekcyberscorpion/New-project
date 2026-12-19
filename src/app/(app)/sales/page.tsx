import Link from "next/link";
import { Badge, Empty, LinkButton, PageHeader, TableWrap } from "@/components/ui";
import { dt, money } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { can } from "@/server/permissions";
import { listSales } from "@/server/sales";

function parseDay(s?: string) {
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00+05:00`) : undefined;
}

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const to = parseDay(sp.to);
  const rows = await listSales(user.ctx, { from: parseDay(sp.from), to: to ? new Date(to.getTime() + 86400000) : undefined, limit: 500 });
  const showCost = can(user.ctx.role, "costs.view");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Sotuvlar">
        {can(user.ctx.role, "sales.create") && <LinkButton href="/sales/new">+ Yangi sotuv</LinkButton>}
      </PageHeader>
      <form className="flex flex-wrap items-end gap-2">
        <div className="field"><label>Dan</label><input type="date" name="from" defaultValue={sp.from} className="input" /></div>
        <div className="field"><label>Gacha</label><input type="date" name="to" defaultValue={sp.to} className="input" /></div>
        <button className="btn-secondary">Ko'rsatish</button>
      </form>
      <TableWrap>
        {rows.length ? (
          <table className="table">
            <thead><tr><th>Raqam</th><th>Sana</th><th>Mijoz</th><th>Ombor</th><th className="num">Summa</th><th className="num">To'langan</th>{showCost && <th className="num">Foyda</th>}<th></th></tr></thead>
            <tbody>
              {rows.map((s) => {
                const profit = s.costTotal !== null ? (Number(s.total) * Number(s.exchangeRate) - Number(s.costTotal)).toFixed(2) : null;
                return (
                  <tr key={s.id} className={s.status === "cancelled" ? "opacity-50" : ""}>
                    <td><Link className="link" href={`/sales/${s.id}`}>{s.number}</Link></td>
                    <td className="whitespace-nowrap">{dt(s.createdAt)}</td>
                    <td>{s.customerName ?? "—"}</td>
                    <td>{s.warehouseName}</td>
                    <td className="num">{money(s.total, s.currency)}</td>
                    <td className="num">{money(s.paidAmount)}</td>
                    {showCost && <td className="num">{money(profit, user.ctx.baseCurrency)}</td>}
                    <td>{s.status === "cancelled" && <Badge tone="red">Bekor</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <Empty>Sotuvlar yo'q</Empty>}
      </TableWrap>
    </div>
  );
}
