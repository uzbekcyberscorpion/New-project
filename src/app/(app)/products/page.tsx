import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { ProductFields } from "@/components/product-fields";
import { Badge, Empty, PageHeader, TableWrap } from "@/components/ui";
import { money } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { listProducts } from "@/server/catalog";
import { can } from "@/server/permissions";
import { createProductAction } from "./actions";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string; all?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rows = await listProducts(user.ctx, { q: sp.q, includeInactive: sp.all === "1" });
  const canManage = can(user.ctx.role, "catalog.manage");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Tovarlar" />
      {canManage && (
        <details className="card">
          <summary className="cursor-pointer font-medium">+ Yangi tovar qo'shish</summary>
          <div className="mt-4">
            <ActionForm action={createProductAction} resetOnSuccess>
              <ProductFields />
            </ActionForm>
          </div>
        </details>
      )}
      <form className="flex gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Nomi, artikul yoki shtrix-kod bo'yicha qidirish" className="input max-w-md" />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="all" value="1" defaultChecked={sp.all === "1"} /> Nofaollar ham</label>
        <button className="btn-secondary">Qidirish</button>
      </form>
      <TableWrap>
        {rows.length ? (
          <table className="table">
            <thead><tr><th>Artikul</th><th>Nomi</th><th>Birlik</th><th className="num">Chakana</th><th className="num">Ulgurji</th><th></th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap">{p.sku}</td>
                  <td><Link className="link" href={`/products/${p.id}`}>{p.name}</Link></td>
                  <td>{p.unit}</td>
                  <td className="num">{money(p.retailPrice)}</td>
                  <td className="num">{money(p.wholesalePrice)}</td>
                  <td>{!p.active && <Badge>Nofaol</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>Tovar topilmadi</Empty>}
      </TableWrap>
    </div>
  );
}
