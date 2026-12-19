import { redirect } from "next/navigation";
import { ShipmentForm } from "@/components/shipment-form";
import { PageHeader } from "@/components/ui";
import { loadPickers } from "@/lib/form-data";
import { requireUser } from "@/lib/session";
import { can } from "@/server/permissions";
import { CURRENCIES } from "@/server/validation";
import { saveShipmentAction } from "../actions";

export default async function NewShipmentPage() {
  const user = await requireUser();
  if (!can(user.ctx.role, "shipments.manage")) redirect("/shipments");
  const p = await loadPickers(user.ctx);
  return (
    <div>
      <PageHeader title="Yangi partiya" />
      {!p.suppliers.length || !p.products.length ? (
        <div className="card">Avval <a className="link" href="/suppliers">ta'minotchi</a> va <a className="link" href="/products">tovarlarni</a> kiriting.</div>
      ) : (
        <ShipmentForm {...p} currencies={CURRENCIES} save={saveShipmentAction.bind(null, null) as never} />
      )}
    </div>
  );
}
