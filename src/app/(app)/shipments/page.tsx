import Link from "next/link";
import { Badge, Empty, LinkButton, PageHeader, TableWrap } from "@/components/ui";
import { day, money } from "@/lib/format";
import { STATUS_TONE } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { can } from "@/server/permissions";
import { listShipments, SHIPMENT_STATUS_LABELS, type ShipmentStatus } from "@/server/shipments";


export default async function ShipmentsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const status = sp.status && sp.status in SHIPMENT_STATUS_LABELS ? (sp.status as ShipmentStatus) : undefined;
  const rows = await listShipments(user.ctx, { status });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Partiyalar (xorijdan xarid)">
        {can(user.ctx.role, "shipments.manage") && <LinkButton href="/shipments/new">+ Yangi partiya</LinkButton>}
      </PageHeader>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/shipments" className={!status ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>Hammasi</Link>
        {(Object.keys(SHIPMENT_STATUS_LABELS) as ShipmentStatus[]).map((s) => (
          <Link key={s} href={`/shipments?status=${s}`} className={status === s ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{SHIPMENT_STATUS_LABELS[s]}</Link>
        ))}
      </div>
      <TableWrap>
        {rows.length ? (
          <table className="table">
            <thead><tr><th>Raqam</th><th>Ta'minotchi</th><th>Holat</th><th>Ombor</th><th>Kutilmoqda</th><th className="num">Tovar summasi</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td><Link className="link" href={`/shipments/${s.id}`}>{s.number}</Link></td>
                  <td>{s.supplierName}</td>
                  <td><Badge tone={STATUS_TONE[s.status]}>{SHIPMENT_STATUS_LABELS[s.status]}</Badge></td>
                  <td>{s.warehouseName}</td>
                  <td>{s.status === "received" ? `Keldi: ${day(s.receivedAt)}` : day(s.expectedDate)}</td>
                  <td className="num">{money(s.goodsTotal, s.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>Partiyalar yo'q</Empty>}
      </TableWrap>
    </div>
  );
}
