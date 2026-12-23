"use client";

import { Select } from "@/components/select";
import { useState } from "react";
import type { ActionState } from "@/lib/action";
import { ActionForm } from "./action-form";

export function PartyPaymentForm({
  action,
  accounts,
  currencies,
  defaultSettle,
  submitLabel,
}: {
  action: (p: ActionState, fd: FormData) => Promise<ActionState>;
  accounts: { id: string; name: string; currency: string }[];
  currencies: readonly string[];
  defaultSettle?: string;
  submitLabel: string;
}) {
  // Standart: qarz valyutasidagi kassa
  const [accountId, setAccountId] = useState((accounts.find((a) => a.currency === defaultSettle) ?? accounts[0])?.id ?? "");
  const acc = accounts.find((a) => a.id === accountId);
  const [settle, setSettle] = useState(defaultSettle ?? acc?.currency ?? "");
  const cross = acc && settle && settle !== acc.currency;
  return (
    <ActionForm action={action} submitLabel={submitLabel} resetOnSuccess>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="field">
          <label>Kassa / hisob</label>
          <Select
            name="cashAccountId"
            className="input"
            value={accountId}
            onChange={(e) => {
              setAccountId(e.target.value);
              // Qarz shu valyutada bo'lmasa, yopiladigan valyutani hisob valyutasiga moslaymiz
              const next = accounts.find((a) => a.id === e.target.value);
              if (next && !defaultSettle) setSettle(next.currency);
            }}
          >
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </Select>
        </div>
        <div className="field">
          <label>Summa {acc ? `(${acc.currency})` : ""}</label>
          <input name="amount" className="input" inputMode="decimal" required />
        </div>
        <div className="field">
          <label>Qaysi valyutadagi qarz yopiladi</label>
          <Select name="settledCurrency" className="input" value={settle} onChange={(e) => setSettle(e.target.value)}>
            {currencies.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </div>
        {cross && (
          <div className="field">
            <label>Qarzdan qancha {settle} yopiladi</label>
            <input name="settledAmount" className="input" inputMode="decimal" required />
          </div>
        )}
        <div className="field sm:col-span-2">
          <label>Izoh</label>
          <input name="note" className="input" maxLength={500} />
        </div>
      </div>
    </ActionForm>
  );
}
