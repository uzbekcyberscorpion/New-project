import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { CustomerFields } from "@/components/party-fields";
import { Empty, PageHeader, TableWrap } from "@/components/ui";
import { money } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { listCustomers } from "@/server/catalog";
import { listPartyBalances } from "@/server/payments";
import { can } from "@/server/permissions";
import { createCustomerAction } from "../parties-actions";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; debt?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [customers, balances] = await Promise.all([listCustomers(user.ctx, { q: sp.q }), listPartyBalances(user.ctx, "customer")]);
  const byId = new Map<string, { currency: string; balance: string }[]>();
  for (const b of balances) byId.set(b.partyId, [...(byId.get(b.partyId) ?? []), b]);
  const rows = sp.debt === "1" ? customers.filter((c) => byId.get(c.id)?.some((b) => !b.balance.startsWith("-"))) : customers;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Mijozlar va qarzlar" />
      {can(user.ctx.role, "customers.manage") && (
        <details className="card">
          <summary className="cursor-pointer font-medium">+ Yangi mijoz</summary>
          <div className="mt-4"><ActionForm action={createCustomerAction} resetOnSuccess><CustomerFields /></ActionForm></div>
        </details>
      )}
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Ism yoki telefon" className="input max-w-sm" />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="debt" value="1" defaultChecked={sp.debt === "1"} /> Faqat qarzdorlar</label>
        <button className="btn-secondary">Qidirish</button>
      </form>
      <TableWrap>
        {rows.length ? (
          <table className="table">
            <thead><tr><th>Mijoz</th><th>Telefon</th><th className="num">Qoldiq (+ bizga qarz, − avans)</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className={c.active ? "" : "opacity-50"}>
                  <td><Link className="link" href={`/customers/${c.id}`}>{c.name}</Link></td>
                  <td>{c.phone}</td>
                  <td className="num">
                    {(byId.get(c.id) ?? []).map((b) => (
                      <div key={b.currency} className={b.balance.startsWith("-") ? "text-green-700" : "text-red-700"}>{money(b.balance, b.currency)}</div>
                    ))}
                    {!byId.get(c.id) && "0"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>Mijozlar yo'q</Empty>}
      </TableWrap>
    </div>
  );
}
