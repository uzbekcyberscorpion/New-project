import { Select } from "@/components/select";
import { ActionForm } from "@/components/action-form";
import { Badge, PageHeader, TableWrap } from "@/components/ui";
import { day, money } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { listUsers } from "@/server/auth";
import { listCashAccounts, listLatestRates, listWarehouses } from "@/server/catalog";
import { can, ROLE_LABELS } from "@/server/permissions";
import { CURRENCIES } from "@/server/validation";
import { today } from "@/lib/format";
import { addCashAccountAction, addUserAction, addWarehouseAction, changePasswordAction, setRateAction, toggleUserAction } from "./actions";

const ACCOUNT_TYPES = { cash: "Naqd", card: "Karta", bank: "Bank" } as const;

export default async function SettingsPage() {
  const user = await requireUser();
  const role = user.ctx.role;
  const [warehouses, accounts, rates, users] = await Promise.all([
    listWarehouses(user.ctx),
    listCashAccounts(user.ctx),
    listLatestRates(user.ctx),
    can(role, "users.manage") ? listUsers(user.ctx) : Promise.resolve([]),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Sozlamalar" />

      {can(role, "rates.manage") && (
        <section className="card">
          <h2 className="mb-1">Valyuta kurslari</h2>
          <p className="muted mb-3">1 birlik valyuta necha {user.ctx.baseCurrency} turadi. Har kuni yangilab turing.</p>
          <div className="mb-3 flex flex-wrap gap-2">
            {rates.map((r) => <Badge key={r.currency} tone="blue">1 {r.currency} = {money(r.rate)} {user.ctx.baseCurrency} ({day(r.date)})</Badge>)}
          </div>
          <ActionForm action={setRateAction} className="flex flex-wrap items-end gap-2" submitLabel="Saqlash">
            <div className="field"><label>Valyuta</label><Select name="currency" className="input">{CURRENCIES.filter((c) => c !== user.ctx.baseCurrency).map((c) => <option key={c}>{c}</option>)}</Select></div>
            <div className="field"><label>Kurs</label><input name="rate" className="input" inputMode="decimal" required /></div>
            <div className="field"><label>Sana</label><input name="date" type="date" className="input" defaultValue={today()} required /></div>
          </ActionForm>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card">
          <h2 className="mb-3">Omborlar</h2>
          <ul className="mb-3 list-inside list-disc text-sm">{warehouses.map((w) => <li key={w.id}>{w.name}</li>)}</ul>
          {can(role, "catalog.manage") && (
            <ActionForm action={addWarehouseAction} className="flex flex-wrap items-end gap-2" submitLabel="Qo'shish" resetOnSuccess>
              <div className="field"><label>Yangi ombor / do'kon nomi</label><input name="name" className="input" required maxLength={200} /></div>
            </ActionForm>
          )}
        </section>
        <section className="card">
          <h2 className="mb-3">Kassalar va hisoblar</h2>
          <ul className="mb-3 list-inside list-disc text-sm">{accounts.map((a) => <li key={a.id}>{a.name} — {ACCOUNT_TYPES[a.type]}, {a.currency}</li>)}</ul>
          {can(role, "catalog.manage") && (
            <ActionForm action={addCashAccountAction} className="flex flex-wrap items-end gap-2" submitLabel="Qo'shish" resetOnSuccess>
              <div className="field"><label>Nomi</label><input name="name" className="input" required maxLength={200} /></div>
              <div className="field"><label>Turi</label><Select name="type" className="input">{Object.entries(ACCOUNT_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div>
              <div className="field"><label>Valyuta</label><Select name="currency" className="input">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
            </ActionForm>
          )}
        </section>
      </div>

      {can(role, "users.manage") && (
        <section className="card">
          <h2 className="mb-3">Xodimlar</h2>
          <TableWrap>
            <table className="table">
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className={u.active ? "" : "opacity-50"}>
                    <td>{u.fullName}</td>
                    <td>{u.login}</td>
                    <td>{ROLE_LABELS[u.role]}</td>
                    <td>
                      {u.role !== "owner" && (
                        <ActionForm action={toggleUserAction.bind(null, u.id, !u.active)} submitLabel={u.active ? "O'chirish" : "Yoqish"} submitClassName="btn-secondary btn-sm" className="flex flex-col gap-1">
                          <span />
                        </ActionForm>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          <h3 className="mb-2 mt-4 font-medium">Yangi xodim</h3>
          <ActionForm action={addUserAction} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-5" submitLabel="Qo'shish" resetOnSuccess>
            <div className="field"><label>Ism</label><input name="fullName" className="input" required /></div>
            <div className="field"><label>Login</label><input name="login" className="input" required autoComplete="off" /></div>
            <div className="field"><label>Parol</label><input name="password" type="password" className="input" required minLength={8} autoComplete="new-password" /></div>
            <div className="field"><label>Lavozim</label>
              <Select name="role" className="input">
                {(["seller", "warehouse", "accountant", "admin"] as const).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </Select>
            </div>
          </ActionForm>
        </section>
      )}

      <section className="card max-w-md">
        <h2 className="mb-3">Parolni o'zgartirish</h2>
        <ActionForm action={changePasswordAction} resetOnSuccess>
          <div className="field"><label>Joriy parol</label><input name="oldPassword" type="password" className="input" required autoComplete="current-password" /></div>
          <div className="field"><label>Yangi parol</label><input name="newPassword" type="password" className="input" required minLength={8} autoComplete="new-password" /></div>
          <div className="field"><label>Yangi parolni takrorlang</label><input name="newPassword2" type="password" className="input" required minLength={8} autoComplete="new-password" /></div>
        </ActionForm>
      </section>
    </div>
  );
}
