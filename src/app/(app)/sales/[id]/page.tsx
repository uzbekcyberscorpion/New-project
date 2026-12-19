import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { PrintButton } from "@/components/print-button";
import { Badge, PageHeader, Stat, TableWrap } from "@/components/ui";
import { day, dt, money, qty } from "@/lib/format";
import { found } from "@/lib/found";
import { requireUser } from "@/lib/session";
import { can } from "@/server/permissions";
import { getSale } from "@/server/sales";
import { cancelSaleAction } from "../actions";

export default async function SalePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const s = await found(getSale(user.ctx, id));
  const base = user.ctx.baseCurrency;
  const revenueBase = (Number(s.total) * Number(s.exchangeRate)).toFixed(2);
  const debt = (Number(s.total) - Number(s.paidAmount)).toFixed(2);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={`Sotuv ${s.number}`}>
        {s.status === "cancelled" && <Badge tone="red">Bekor qilingan</Badge>}
        <PrintButton />
      </PageHeader>

      <div className="card grid grid-cols-1 gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><span className="muted">Sana:</span> {dt(s.createdAt)}</div>
        <div><span className="muted">Mijoz:</span> {s.customer ? <Link className="link" href={`/customers/${s.customer.id}`}>{s.customer.name}</Link> : "oddiy xaridor"}</div>
        <div><span className="muted">Ombor:</span> {s.warehouse.name}</div>
        {s.currency !== base && <div><span className="muted">Kurs:</span> 1 {s.currency} = {money(s.exchangeRate)} {base}</div>}
        {s.dueDate && <div><span className="muted">Qarz muddati:</span> {day(s.dueDate)}</div>}
        {s.notes && <div className="sm:col-span-4"><span className="muted">Izoh:</span> {s.notes}</div>}
        {s.cancelReason && <div className="text-red-700 sm:col-span-4">Bekor qilish sababi: {s.cancelReason} ({dt(s.cancelledAt)})</div>}
      </div>

      <TableWrap>
        <table className="table">
          <thead><tr><th>Tovar</th><th className="num">Miqdor</th><th className="num">Narx</th><th className="num">Summa</th></tr></thead>
          <tbody>
            {s.items.map((i) => (
              <tr key={i.id}>
                <td>{i.productName} <span className="text-xs text-slate-500">{i.sku}</span></td>
                <td className="num">{qty(i.quantity)} {i.unit}</td>
                <td className="num">{money(i.unitPrice)}</td>
                <td className="num">{money(i.lineTotal)}</td>
              </tr>
            ))}
            {Number(s.discount) > 0 && <tr><td colSpan={3}>Chegirma</td><td className="num">−{money(s.discount)}</td></tr>}
            <tr><td colSpan={3} className="font-semibold">Jami</td><td className="num font-semibold">{money(s.total, s.currency)}</td></tr>
            <tr><td colSpan={3}>To'landi</td><td className="num">{money(s.paidAmount, s.currency)}</td></tr>
            {Number(debt) > 0 && <tr><td colSpan={3} className="text-red-700">Nasiyaga</td><td className="num text-red-700">{money(debt, s.currency)}</td></tr>}
          </tbody>
        </table>
      </TableWrap>

      {s.costTotal !== null && (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 print:hidden">
          <Stat label="Tushum" value={money(revenueBase, base)} />
          <Stat label="Tannarx (FIFO)" value={money(s.costTotal, base)} />
          <Stat label="Foyda" value={money((Number(revenueBase) - Number(s.costTotal)).toFixed(2), base)} tone="green" />
        </section>
      )}

      {s.status === "posted" && can(user.ctx.role, "sales.cancel") && (
        <div className="card max-w-lg print:hidden">
          <h2 className="mb-1">Sotuvni bekor qilish</h2>
          <p className="muted mb-3">Tovar omborga qaytadi, olingan pul kassadan chiqariladi, mijoz qarzi kamayadi.</p>
          <ActionForm action={cancelSaleAction.bind(null, id)} submitLabel="Bekor qilish" submitClassName="btn-danger" confirmText="Sotuvni bekor qilasizmi?">
            <input name="reason" className="input" placeholder="Sabab (majburiy)" required maxLength={500} />
          </ActionForm>
        </div>
      )}
    </div>
  );
}
