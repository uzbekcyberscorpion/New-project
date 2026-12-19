import { redirect } from "next/navigation";
import { SaleForm } from "@/components/sale-form";
import { PageHeader } from "@/components/ui";
import { loadPickers } from "@/lib/form-data";
import { requireUser } from "@/lib/session";
import { listCashAccounts, listCustomers, listLatestRates } from "@/server/catalog";
import { listAvailability } from "@/server/inventory";
import { can } from "@/server/permissions";
import { CURRENCIES } from "@/server/validation";
import { createSaleAction } from "../actions";

export default async function NewSalePage() {
  const user = await requireUser();
  if (!can(user.ctx.role, "sales.create")) redirect("/sales");
  const [p, customers, cash, availability, rates] = await Promise.all([
    loadPickers(user.ctx),
    listCustomers(user.ctx),
    listCashAccounts(user.ctx),
    listAvailability(user.ctx),
    listLatestRates(user.ctx),
  ]);
  return (
    <div>
      <PageHeader title="Yangi sotuv" />
      <SaleForm
        products={p.products}
        warehouses={p.warehouses}
        customers={customers.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, phone: c.phone }))}
        cashAccounts={cash.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, currency: c.currency }))}
        availability={availability}
        currencies={CURRENCIES}
        baseCurrency={user.ctx.baseCurrency}
        rates={Object.fromEntries(rates.map((r) => [r.currency, r.rate]))}
        save={createSaleAction as never}
      />
    </div>
  );
}
