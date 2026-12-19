import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { SupplierFields } from "@/components/party-fields";
import { Empty, PageHeader, TableWrap } from "@/components/ui";
import { money } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { listSuppliers } from "@/server/catalog";
import { listPartyBalances } from "@/server/payments";
import { can } from "@/server/permissions";
import { createSupplierAction } from "../parties-actions";

export default async function SuppliersPage() {
  const user = await requireUser();
  const [suppliers, balances] = await Promise.all([listSuppliers(user.ctx), listPartyBalances(user.ctx, "supplier")]);
  const byId = new Map<string, { currency: string; balance: string }[]>();
  for (const b of balances) byId.set(b.partyId, [...(byId.get(b.partyId) ?? []), b]);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Ta'minotchilar" />
      <p className="muted -mt-2">Xorijiy zavodlar, logistika kompaniyalari, brokerlar — hammasi shu yerda.</p>
      {can(user.ctx.role, "catalog.manage") && (
        <details className="card">
          <summary className="cursor-pointer font-medium">+ Yangi ta'minotchi</summary>
          <div className="mt-4"><ActionForm action={createSupplierAction} resetOnSuccess><SupplierFields /></ActionForm></div>
        </details>
      )}
      <TableWrap>
        {suppliers.length ? (
          <table className="table">
            <thead><tr><th>Nomi</th><th>Davlat</th><th>Valyuta</th><th className="num">Qoldiq (+ biz qarzmiz, − avans)</th></tr></thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id} className={s.active ? "" : "opacity-50"}>
                  <td><Link className="link" href={`/suppliers/${s.id}`}>{s.name}</Link></td>
                  <td>{s.country}</td>
                  <td>{s.currency}</td>
                  <td className="num">
                    {(byId.get(s.id) ?? []).map((b) => (
                      <div key={b.currency} className={b.balance.startsWith("-") ? "text-green-700" : "text-red-700"}>{money(b.balance, b.currency)}</div>
                    ))}
                    {!byId.get(s.id) && "0"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>Ta'minotchilar yo'q</Empty>}
      </TableWrap>
    </div>
  );
}
