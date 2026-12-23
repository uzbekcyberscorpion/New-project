import { Select } from "@/components/select";
import { CURRENCIES } from "@/server/validation";

export function CustomerFields({ c }: { c?: { name: string; phone: string | null; notes: string | null; creditLimit: string | null } }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="field"><label>Nomi / ismi</label><input name="name" className="input" required maxLength={200} defaultValue={c?.name} /></div>
      <div className="field"><label>Telefon</label><input name="phone" className="input" type="tel" maxLength={50} defaultValue={c?.phone ?? ""} /></div>
      <div className="field"><label>Qarz limiti (bo'sh — cheklanmagan)</label><input name="creditLimit" className="input" inputMode="decimal" defaultValue={c?.creditLimit ?? ""} /></div>
      <div className="field"><label>Izoh</label><input name="notes" className="input" maxLength={1000} defaultValue={c?.notes ?? ""} /></div>
    </div>
  );
}

export function SupplierFields({ s }: { s?: { name: string; country: string | null; phone: string | null; currency: string; notes: string | null } }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="field sm:col-span-2"><label>Nomi</label><input name="name" className="input" required maxLength={200} defaultValue={s?.name} /></div>
      <div className="field"><label>Davlat</label><input name="country" className="input" maxLength={100} defaultValue={s?.country ?? ""} /></div>
      <div className="field"><label>Telefon / aloqa</label><input name="phone" className="input" maxLength={50} defaultValue={s?.phone ?? ""} /></div>
      <div className="field">
        <label>Hisob-kitob valyutasi</label>
        <Select name="currency" className="input" defaultValue={s?.currency ?? "USD"}>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </Select>
      </div>
      <div className="field sm:col-span-2"><label>Izoh</label><input name="notes" className="input" maxLength={1000} defaultValue={s?.notes ?? ""} /></div>
    </div>
  );
}
