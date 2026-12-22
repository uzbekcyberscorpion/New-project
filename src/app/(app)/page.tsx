import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Empty, Stat, TableWrap } from "@/components/ui";
import { Icon } from "@/components/icons";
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
      <Greeting name={user.fullName} canSell={can(user.ctx.role, "sales.create")} canShip={can(user.ctx.role, "shipments.manage")} canPay={can(user.ctx.role, "payments.customer")} />

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {d.monthNetProfit !== null ? (
          <Stat variant="hero" icon="wallet" label="Shu oy sof foyda" value={money(d.monthNetProfit, b)} hint={d.monthExpenses.missingRates.length ? `Kurs kiritilmagan: ${d.monthExpenses.missingRates.join(", ")}` : `Savdo ${money(d.monthSales.revenue, b)} · xarajat ${money(d.monthExpenses.totalBase, b)}`} />
        ) : (
          <Stat variant="hero" icon="receipt" label="Shu oy savdo" value={money(d.monthSales.revenue, b)} hint={`${d.monthSales.count} ta sotuv`} />
        )}
        <Stat icon="receipt" accent="atlas" label="Bugungi savdo" value={money(d.todaySales.revenue, b)} hint={`${d.todaySales.count} ta sotuv${d.todaySales.grossProfit !== null ? ` · foyda ${money(d.todaySales.grossProfit, b)}` : ""}`} />
        {d.monthSales.grossProfit !== null && (
          <Stat icon="tag" accent="green" label="Shu oy yalpi foyda" value={money(d.monthSales.grossProfit, b)} hint={`Xarajatlar: ${money(d.monthExpenses.totalBase, b)}`} />
        )}

        <Stat icon="users" accent="red" label="Mijozlar qarzi (bizga)" value={totals(d.receivables.totals)} tone={d.receivables.totals.length ? "red" : undefined} />
        <Stat icon="factory" accent="lapis" label="Ta'minotchilarga qarzimiz" value={totals(d.payables.totals)} hint={d.payables.advances.length ? <>Avans: {d.payables.advances.map((a) => money(a.amount, a.currency)).join(", ")}</> : undefined} />
        {d.stockValue !== null && <Stat icon="box" accent="saffron" label="Ombordagi tovar (tannarxda)" value={money(d.stockValue, b)} />}
        <Stat icon="bag" accent={d.lowStockCount ? "red" : "green"} label="Kam qolgan tovarlar" value={d.lowStockCount} tone={d.lowStockCount ? "red" : undefined} />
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

function Greeting({ name, canSell, canShip, canPay }: { name: string; canSell: boolean; canShip: boolean; canPay: boolean }) {
  const now = new Date();
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Tashkent" }).format(now));
  const hello = h < 5 ? "Xayrli tun" : h < 11 ? "Xayrli tong" : h < 18 ? "Xayrli kun" : "Xayrli kech";
  const first = name.trim().split(/\s+/)[0];
  const actions = [
    canSell && { href: "/sales/new", label: "Yangi sotuv", icon: "plus", cls: "btn-primary" },
    canShip && { href: "/shipments/new", label: "Yangi partiya", icon: "ship", cls: "btn-secondary" },
    canPay && { href: "/customers", label: "To'lov qabul qilish", icon: "wallet", cls: "btn-secondary" },
  ].filter(Boolean) as { href: string; label: string; icon: string; cls: string }[];
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="text-sm font-semibold text-amber-700">{uzDate(now)}</div>
        <h1 className="text-2xl sm:text-3xl">{hello}, {first}!</h1>
      </div>
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className={a.cls}><Icon name={a.icon} className="h-4 w-4" />{a.label}</Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Brauzerlarning uz-Latn tarjimasi turlicha bo'lgani uchun oy va kun nomlari qo'lda. */
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const DAYS = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
function uzDate(d: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { year: "numeric", month: "numeric", day: "numeric", weekday: "short", timeZone: "Asia/Tashkent" }).formatToParts(d).map((p) => [p.type, p.value]),
  );
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday ?? "");
  return `${DAYS[wd] ?? ""}, ${Number(parts.day)}-${MONTHS[Number(parts.month) - 1] ?? ""}`;
}
