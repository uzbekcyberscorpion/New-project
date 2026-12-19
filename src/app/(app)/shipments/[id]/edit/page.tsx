import { redirect } from "next/navigation";
import { ShipmentForm } from "@/components/shipment-form";
import { PageHeader } from "@/components/ui";
import { found } from "@/lib/found";
import { loadPickers } from "@/lib/form-data";
import { requireUser } from "@/lib/session";
import { can } from "@/server/permissions";
import { getShipment } from "@/server/shipments";
import { CURRENCIES } from "@/server/validation";
import { saveShipmentAction } from "../../actions";

export default async function EditShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const s = await found(getShipment(user.ctx, id));
  if (!can(user.ctx.role, "shipments.manage") || s.status === "received" || s.status === "cancelled") redirect(`/shipments/${id}`);
  const p = await loadPickers(user.ctx);
  return (
    <div>
      <PageHeader title={`Partiya ${s.number}: tahrirlash`} />
      <ShipmentForm
        {...p}
        currencies={CURRENCIES}
        initial={{ ...s, items: s.items, costs: s.costs }}
        save={saveShipmentAction.bind(null, id) as never}
      />
    </div>
  );
}
