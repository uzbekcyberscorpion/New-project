import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { LedgerTable } from "@/components/ledger-table";
import { PartyPaymentForm } from "@/components/party-payment-form";
import { CustomerFields } from "@/components/party-fields";
import { Badge, Empty, PageHeader, Stat, TableWrap } from "@/components/ui";
import { dt, money } from "@/lib/format";
import { found } from "@/lib/found";
import { requireUser } from "@/lib/session";
import { getCustomer, listCashAccounts } from "@/server/catalog";
import { getPartyBalances, getPartyLedger } from "@/server/payments";
import { can } from "@/server/permissions";
import { listSales } from "@/server/sales";
import { CURRENCIES } from "@/server/validation";
import { partyPaymentAction, updateCustomerAction } from "../../parties-actions";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const c = await found(getCustomer(user.ctx, id));
  const [balances, ledger, sales, accounts] = await Promise.all([
    getPartyBalances(user.ctx, "customer", id),
    getPartyLedger(user.ctx, "customer", id),
    listSales(user.ctx, { customerId: id, limit: 50 }),
    listCashAccounts(user.ctx),
  ]);
  const active = accounts.filter((a) => a.active);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={c.name}>{!c.active && <Badge>Nofaol</Badge>}</PageHeader>
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {balances.length ? balances.map((b) => (
          <Stat key={b.currency} label={b.balance.startsWith("-") ? `Avans (${b.currency})` : `Qarzi (${b.currency})`} value={money(b.balance.replace("-", ""), b.currency)} tone={b.balance.startsWith("-") ? "green" : "red"} />
        )) : <Stat label="Qarz" value="Yo'q" tone="green" />}
        {c.creditLimit && <Stat label="Qarz limiti" value={money(c.creditLimit, user.ctx.baseCurrency)} />}
        {c.phone && <Stat label="Telefon" value={<a className="link" href={`tel:${c.phone}`}>{c.phone}</a>} />}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {can(user.ctx.role, "payments.customer") && (
          <div className="card">
            <h2 className="mb-3">To'lov qabul qilish</h2>
            {active.length ? (
              <PartyPaymentForm action={partyPaymentAction.bind(null, "customer_in", id)} accounts={active} currencies={CURRENCIES} defaultSettle={balances.find((b) => !b.balance.startsWith("-"))?.currency} submitLabel="To'lovni saqlash" />
            ) : <p className="muted">Avval sozlamalarda kassa qo'shing</p>}
          </div>
        )}
        {can(user.ctx.role, "customers.manage") && (
          <div className="card">
            <h2 className="mb-3">Ma'lumotlar</h2>
            <ActionForm action={updateCustomerAction.bind(null, id)}>
              <CustomerFields c={c} />
              <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={c.active} /> Faol</label>
            </ActionForm>
          </div>
        )}
      </div>

      <div>
        <h2 className="mb-2">Hisob-kitob tarixi</h2>
        <LedgerTable rows={ledger} positiveLabel="Qarz oshdi" negativeLabel="To'landi / kamaydi" />
      </div>

      <div>
        <h2 className="mb-2">Xaridlari</h2>
        <TableWrap>
          {sales.length ? (
            <table className="table"><tbody>
              {sales.map((s) => (
                <tr key={s.id} className={s.status === "cancelled" ? "opacity-50" : ""}>
                  <td><Link className="link" href={`/sales/${s.id}`}>{s.number}</Link></td>
                  <td>{dt(s.createdAt)}</td>
                  <td className="num">{money(s.total, s.currency)}</td>
                  <td>{s.status === "cancelled" && <Badge tone="red">Bekor</Badge>}</td>
                </tr>
              ))}
            </tbody></table>
          ) : <Empty>Xaridlar yo'q</Empty>}
        </TableWrap>
      </div>
    </div>
  );
}
