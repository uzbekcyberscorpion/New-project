import { Select } from "@/components/select";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Badge, Empty, PageHeader, Stat, TableWrap } from "@/components/ui";
import { day, dt, money, qty } from "@/lib/format";
import { found } from "@/lib/found";
import { STATUS_TONE } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { getRate } from "@/server/catalog";
import { can } from "@/server/permissions";
import { COST_TYPE_LABELS, getShipment, getShipmentProfit, SHIPMENT_STATUS_LABELS } from "@/server/shipments";
import { receiveAction, setStatusAction } from "../actions";

const NEXT_STATUSES = [
  ["draft", "Tayyorlanmoqda"],
  ["ordered", "Buyurtma berildi"],
  ["in_transit", "Yo'lda"],
  ["customs", "Bojxonada"],
] as const;

export default async function ShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const s = await found(getShipment(user.ctx, id));
  const open = s.status !== "received" && s.status !== "cancelled";
  const showCost = can(user.ctx.role, "costs.view");
  const profit = s.status === "received" && showCost ? await getShipmentProfit(user.ctx, id) : null;
  const base = user.ctx.baseCurrency;
  const goodsTotal = s.items.reduce((a, i) => a + Number(i.quantity) * Number(i.unitPrice), 0);
  // Qabul formasi uchun taklif qilinadigan kurslar
  const suggestedRate = open && s.currency !== base ? await getRate(user.ctx, s.currency) : null;
  const foreignCosts = s.costs.filter((c) => c.currency !== base && c.currency !== s.currency);
  const costRateSuggestions = open
    ? Object.fromEntries(await Promise.all(foreignCosts.map(async (c) => [c.id, await getRate(user.ctx, c.currency)] as const)))
    : {};

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={`Partiya ${s.number}`}>
        <Badge tone={STATUS_TONE[s.status]}>{SHIPMENT_STATUS_LABELS[s.status]}</Badge>
        {open && can(user.ctx.role, "shipments.manage") && <Link className="btn-secondary" href={`/shipments/${id}/edit`}>Tahrirlash</Link>}
      </PageHeader>

      <div className="card grid grid-cols-1 gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><span className="muted">Ta'minotchi:</span> <Link className="link" href={`/suppliers/${s.supplier.id}`}>{s.supplier.name}</Link></div>
        <div><span className="muted">Ombor:</span> {s.warehouse.name}</div>
        <div><span className="muted">Buyurtma:</span> {day(s.orderDate)}</div>
        <div><span className="muted">Kutilmoqda:</span> {day(s.expectedDate)}</div>
        {s.trackingInfo && <div className="sm:col-span-2"><span className="muted">Yuk:</span> {s.trackingInfo}</div>}
        {s.receivedAt && <div><span className="muted">Qabul qilingan:</span> {dt(s.receivedAt)}</div>}
        {s.exchangeRate && <div><span className="muted">Kurs:</span> 1 {s.currency} = {money(s.exchangeRate)} {base}</div>}
        {s.notes && <div className="sm:col-span-4"><span className="muted">Izoh:</span> {s.notes}</div>}
      </div>

      {profit && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Sotildi" value={`${qty(profit.soldQty)} / ${qty(profit.receivedQty)}`} />
          <Stat label="Tushum" value={money(profit.revenue, base)} />
          <Stat label="Tannarx" value={money(profit.cost, base)} />
          <Stat label="Foyda" value={money(profit.profit, base)} tone={profit.profit.startsWith("-") ? "red" : "green"} />
          <Stat label="Omborda qoldi" value={money(profit.remainingValue, base)} hint={`${qty(profit.remainingQty)} birlik`} />
        </section>
      )}

      <div>
        <h2 className="mb-2">Tovarlar</h2>
        <TableWrap>
          <table className="table">
            <thead>
              <tr><th>Tovar</th><th className="num">Miqdor</th><th className="num">Narx ({s.currency})</th><th className="num">Summa ({s.currency})</th>{showCost && s.status === "received" && <th className="num">To'liq tannarx ({base})</th>}</tr>
            </thead>
            <tbody>
              {s.items.map((i) => (
                <tr key={i.id}>
                  <td><Link className="link" href={`/products/${i.productId}`}>{i.productName}</Link> <span className="text-xs text-slate-500">{i.sku}</span></td>
                  <td className="num">{qty(i.quantity)} {i.unit}</td>
                  <td className="num">{money(i.unitPrice)}</td>
                  <td className="num">{money((Number(i.quantity) * Number(i.unitPrice)).toFixed(2))}</td>
                  {showCost && s.status === "received" && <td className="num font-medium">{money(i.landedUnitCost)}</td>}
                </tr>
              ))}
              <tr><td colSpan={3} className="font-medium">Jami</td><td className="num font-medium">{money(goodsTotal.toFixed(2), s.currency)}</td>{showCost && s.status === "received" && <td />}</tr>
            </tbody>
          </table>
        </TableWrap>
      </div>

      <div>
        <h2 className="mb-2">Qo'shimcha xarajatlar</h2>
        <TableWrap>
          {s.costs.length ? (
            <table className="table">
              <thead><tr><th>Turi</th><th>Izoh</th><th>Kimga</th><th className="num">Summa</th><th className="num">Kurs</th></tr></thead>
              <tbody>
                {s.costs.map((c) => (
                  <tr key={c.id}>
                    <td>{COST_TYPE_LABELS[c.type]}</td>
                    <td>{c.description}</td>
                    <td>{c.supplierName ?? "alohida to'lanadi"}</td>
                    <td className="num">{money(c.amount, c.currency)}</td>
                    <td className="num">{c.exchangeRate ? money(c.exchangeRate) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>Qo'shimcha xarajat yo'q</Empty>}
        </TableWrap>
      </div>

      {open && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {can(user.ctx.role, "shipments.manage") && (
            <div className="card">
              <h2 className="mb-3">Holatni o'zgartirish</h2>
              <ActionForm action={setStatusAction.bind(null, id)} submitLabel="O'zgartirish">
                <Select name="status" className="input" defaultValue={s.status}>
                  {NEXT_STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  <option value="cancelled">Bekor qilish</option>
                </Select>
              </ActionForm>
            </div>
          )}
          {can(user.ctx.role, "shipments.receive") && (
            <div className="card">
              <h2 className="mb-1">Omborga qabul qilish</h2>
              <p className="muted mb-3">Tovarlar omborga kiradi, tannarx hisoblanadi va ta'minotchiga qarz yoziladi. Shundan keyin partiyani o'zgartirib bo'lmaydi.</p>
              <ActionForm action={receiveAction.bind(null, id)} submitLabel="Qabul qilish" confirmText="Partiyani omborga qabul qilasizmi? Bu amalni qaytarib bo'lmaydi.">
                {s.currency !== base && (
                  <div className="field">
                    <label>Kurs: 1 {s.currency} = ? {base}</label>
                    <input name="exchangeRate" className="input" inputMode="decimal" required defaultValue={suggestedRate ?? ""} />
                  </div>
                )}
                {foreignCosts.map((c) => (
                  <div key={c.id} className="field">
                    <label>{COST_TYPE_LABELS[c.type]} kursi: 1 {c.currency} = ? {base}</label>
                    <input name={`costRate_${c.id}`} className="input" inputMode="decimal" required defaultValue={c.exchangeRate ?? costRateSuggestions[c.id] ?? ""} />
                  </div>
                ))}
              </ActionForm>
            </div>
          )}
        </div>
      )}

      {s.payments.length > 0 && (
        <div>
          <h2 className="mb-2">Shu partiya bo'yicha to'lovlar</h2>
          <TableWrap>
            <table className="table">
              <tbody>
                {s.payments.map((p) => (
                  <tr key={p.id}>
                    <td>{p.number}</td>
                    <td>{dt(p.createdAt)}</td>
                    <td className="num">{money(p.amount)}</td>
                    <td>{p.cancelled && <Badge tone="red">Bekor qilingan</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </div>
      )}
    </div>
  );
}
