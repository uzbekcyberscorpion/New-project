import { ActionForm } from "@/components/action-form";
import { ProductFields } from "@/components/product-fields";
import { Empty, PageHeader, TableWrap } from "@/components/ui";
import { dt, money, qty } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getProduct } from "@/server/catalog";
import { found } from "@/lib/found";
import { getProductMovements, getProductStockByWarehouse } from "@/server/inventory";
import { can } from "@/server/permissions";
import { updateProductAction } from "../actions";

const MOVE_LABELS: Record<string, string> = {
  receipt: "Partiya qabul",
  sale: "Sotuv",
  sale_cancel: "Sotuv bekor",
  adjustment_in: "Inventarizatsiya (+)",
  adjustment_out: "Inventarizatsiya (−)",
  transfer_in: "Ko'chirish (kirim)",
  transfer_out: "Ko'chirish (chiqim)",
};

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const p = await found(getProduct(user.ctx, id));
  const canStock = can(user.ctx.role, "stock.view");
  const [stock, moves] = canStock ? await Promise.all([getProductStockByWarehouse(user.ctx, id), getProductMovements(user.ctx, id)]) : [[], []];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={p.name} />
      {can(user.ctx.role, "catalog.manage") && (
        <div className="card">
          <ActionForm action={updateProductAction.bind(null, id)}>
            <ProductFields p={p} />
            <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={p.active} /> Faol (sotuvda)</label>
          </ActionForm>
        </div>
      )}
      {canStock && (
        <>
          <div>
            <h2 className="mb-2">Omborlardagi qoldiq</h2>
            <TableWrap>
              {stock.length ? (
                <table className="table"><tbody>
                  {stock.map((s) => <tr key={s.warehouseId}><td>{s.warehouseName}</td><td className="num">{qty(s.quantity)} {p.unit}</td></tr>)}
                </tbody></table>
              ) : <Empty>Omborda yo'q</Empty>}
            </TableWrap>
          </div>
          <div>
            <h2 className="mb-2">Harakatlar tarixi</h2>
            <TableWrap>
              {moves.length ? (
                <table className="table">
                  <thead><tr><th>Sana</th><th>Turi</th><th>Ombor</th><th className="num">Miqdor</th><th className="num">Tannarx</th></tr></thead>
                  <tbody>
                    {moves.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap">{dt(m.createdAt)}</td>
                        <td>{MOVE_LABELS[m.type] ?? m.type}</td>
                        <td>{m.warehouseName}</td>
                        <td className={`num ${m.quantity.startsWith("-") ? "text-red-700" : "text-green-700"}`}>{qty(m.quantity)}</td>
                        <td className="num">{money(m.unitCost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <Empty />}
            </TableWrap>
          </div>
        </>
      )}
    </div>
  );
}
