import { ActionForm } from "@/components/action-form";
import { LedgerTable } from "@/components/ledger-table";
import { PartyPaymentForm } from "@/components/party-payment-form";
import { SupplierFields } from "@/components/party-fields";
import { Badge, PageHeader, Stat } from "@/components/ui";
import { money } from "@/lib/format";
import { found } from "@/lib/found";
import { requireUser } from "@/lib/session";
import { getSupplier, listCashAccounts } from "@/server/catalog";
import { getPartyBalances, getPartyLedger } from "@/server/payments";
import { can } from "@/server/permissions";
import { CURRENCIES } from "@/server/validation";
import { partyPaymentAction, updateSupplierAction } from "../../parties-actions";

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const s = await found(getSupplier(user.ctx, id));
  const [balances, ledger, accounts] = await Promise.all([
    getPartyBalances(user.ctx, "supplier", id),
    getPartyLedger(user.ctx, "supplier", id),
    listCashAccounts(user.ctx),
  ]);
  const active = accounts.filter((a) => a.active);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={s.name}>{!s.active && <Badge>Nofaol</Badge>}</PageHeader>
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {balances.length ? balances.map((b) => (
          <Stat key={b.currency} label={b.balance.startsWith("-") ? `Bizning avansimiz (${b.currency})` : `Bizning qarzimiz (${b.currency})`} value={money(b.balance.replace("-", ""), b.currency)} tone={b.balance.startsWith("-") ? "green" : "red"} />
        )) : <Stat label="Qarz" value="Yo'q" tone="green" />}
      </section>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {can(user.ctx.role, "payments.manage") && (
          <div className="card">
            <h2 className="mb-3">Ta'minotchiga to'lov</h2>
            {active.length ? (
              <PartyPaymentForm action={partyPaymentAction.bind(null, "supplier_out", id)} accounts={active} currencies={CURRENCIES} defaultSettle={s.currency} submitLabel="To'lovni saqlash" />
            ) : <p className="muted">Avval sozlamalarda kassa qo'shing</p>}
          </div>
        )}
        {can(user.ctx.role, "catalog.manage") && (
          <div className="card">
            <h2 className="mb-3">Ma'lumotlar</h2>
            <ActionForm action={updateSupplierAction.bind(null, id)}>
              <SupplierFields s={s} />
              <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={s.active} /> Faol</label>
            </ActionForm>
          </div>
        )}
      </div>
      <div>
        <h2 className="mb-2">Hisob-kitob tarixi</h2>
        <LedgerTable rows={ledger} positiveLabel="Qarzimiz oshdi" negativeLabel="To'ladik" />
      </div>
    </div>
  );
}
