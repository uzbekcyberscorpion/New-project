import { Select } from "@/components/select";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Badge, Empty, PageHeader, Stat, TableWrap } from "@/components/ui";
import { dt, money } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { listCashBalances, listPayments, PAYMENT_KIND_LABELS } from "@/server/payments";
import { can } from "@/server/permissions";
import { cancelPaymentAction, cashOpAction } from "./actions";

const EXPENSE_CATEGORIES = ["Ijara", "Ish haqi", "Kommunal", "Transport", "Soliq", "Reklama", "Aloqa", "Boshqa"];

export default async function CashPage() {
  const user = await requireUser();
  if (!can(user.ctx.role, "payments.manage")) redirect("/");
  const [balances, payments] = await Promise.all([listCashBalances(user.ctx), listPayments(user.ctx, { limit: 300 })]);
  const accounts = balances.filter((b) => b.active);
  const accountSelect = (name = "cashAccountId") => (
    <Select name={name} className="input" required>
      {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
    </Select>
  );
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Kassa va to'lovlar" />
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {balances.map((b) => <Stat key={b.id} label={b.name} value={money(b.balance, b.currency)} />)}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="card">
          <h2 className="mb-3">Xarajat</h2>
          <ActionForm action={cashOpAction.bind(null, "expense")} resetOnSuccess>
            <div className="field"><label>Hisob</label>{accountSelect()}</div>
            <div className="field"><label>Summa</label><input name="amount" className="input" inputMode="decimal" required /></div>
            <div className="field">
              <label>Turi</label>
              <input name="category" className="input" list="expense-cats" required maxLength={100} />
              <datalist id="expense-cats">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div className="field"><label>Izoh</label><input name="note" className="input" maxLength={500} /></div>
          </ActionForm>
        </div>
        <div className="card">
          <h2 className="mb-3">Boshqa kirim</h2>
          <p className="muted mb-2">Masalan, boshlang'ich qoldiq yoki egasining qo'shgan puli.</p>
          <ActionForm action={cashOpAction.bind(null, "income")} resetOnSuccess>
            <div className="field"><label>Hisob</label>{accountSelect()}</div>
            <div className="field"><label>Summa</label><input name="amount" className="input" inputMode="decimal" required /></div>
            <div className="field"><label>Turi</label><input name="category" className="input" required maxLength={100} defaultValue="Boshlang'ich qoldiq" /></div>
            <div className="field"><label>Izoh</label><input name="note" className="input" maxLength={500} /></div>
          </ActionForm>
        </div>
        <div className="card">
          <h2 className="mb-3">O'tkazma / valyuta ayirboshlash</h2>
          <ActionForm action={cashOpAction.bind(null, "transfer")} resetOnSuccess>
            <div className="field"><label>Qaysi hisobdan</label>{accountSelect()}</div>
            <div className="field"><label>Summa</label><input name="amount" className="input" inputMode="decimal" required /></div>
            <div className="field"><label>Qaysi hisobga</label>{accountSelect("toCashAccountId")}</div>
            <div className="field"><label>Tushgan summa (valyuta boshqa bo'lsa)</label><input name="toAmount" className="input" inputMode="decimal" /></div>
            <div className="field"><label>Izoh</label><input name="note" className="input" maxLength={500} /></div>
          </ActionForm>
        </div>
      </div>

      <div>
        <h2 className="mb-2">Oxirgi to'lovlar</h2>
        <TableWrap>
          {payments.length ? (
            <table className="table">
              <thead><tr><th>Raqam</th><th>Sana</th><th>Turi</th><th>Kim / nima</th><th>Hisob</th><th className="num">Summa</th><th></th></tr></thead>
              <tbody>
                {payments.map((p) => {
                  const outgoing = p.kind === "expense" || p.kind === "supplier_out" || p.kind === "transfer";
                  return (
                    <tr key={p.id} className={p.cancelled ? "opacity-50" : ""}>
                      <td>{p.number}</td>
                      <td className="whitespace-nowrap">{dt(p.createdAt)}</td>
                      <td>{PAYMENT_KIND_LABELS[p.kind]}</td>
                      <td>{p.customerName ?? p.supplierName ?? p.expenseCategory}{p.note ? <div className="text-xs text-slate-500">{p.note}</div> : null}</td>
                      <td>{p.accountName}</td>
                      <td className={`num ${outgoing ? "text-red-700" : "text-green-700"}`}>{outgoing ? "−" : "+"}{money(p.amount, p.currency)}</td>
                      <td>
                        {p.cancelled ? <Badge tone="red">Bekor</Badge> : !p.saleId && (
                          <ActionForm action={cancelPaymentAction.bind(null, p.id)} submitLabel="Bekor qilish" submitClassName="btn-secondary btn-sm" confirmText={`${p.number} to'lovini bekor qilasizmi?`} className="flex flex-col gap-1">
                            <span />
                          </ActionForm>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <Empty>To'lovlar yo'q</Empty>}
        </TableWrap>
      </div>
    </div>
  );
}
