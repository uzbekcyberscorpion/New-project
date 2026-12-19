import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { getCurrentUser } from "@/lib/session";
import { CURRENCIES } from "@/server/validation";
import { registerAction } from "../actions";

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-4">
      <div className="card">
        <h1 className="mb-1">Kompaniyani ro'yxatdan o'tkazish</h1>
        <p className="muted mb-4">Siz kompaniya egasi sifatida ro'yxatdan o'tasiz va keyin xodimlarni qo'shasiz.</p>
        <ActionForm action={registerAction} submitLabel="Ro'yxatdan o'tish" submitClassName="btn-primary w-full">
          <div className="field">
            <label htmlFor="orgName">Kompaniya nomi</label>
            <input id="orgName" name="orgName" className="input" required maxLength={200} />
          </div>
          <div className="field">
            <label htmlFor="baseCurrency">Asosiy valyuta (hisobotlar shu valyutada)</label>
            <select id="baseCurrency" name="baseCurrency" className="input" defaultValue="UZS">
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="fullName">Ismingiz</label>
            <input id="fullName" name="fullName" className="input" required maxLength={200} />
          </div>
          <div className="field">
            <label htmlFor="login">Login</label>
            <input id="login" name="login" className="input" autoComplete="username" required minLength={3} maxLength={50} />
          </div>
          <div className="field">
            <label htmlFor="password">Parol (kamida 8 belgi)</label>
            <input id="password" name="password" type="password" className="input" autoComplete="new-password" required minLength={8} />
          </div>
          <div className="field">
            <label htmlFor="password2">Parolni takrorlang</label>
            <input id="password2" name="password2" type="password" className="input" autoComplete="new-password" required minLength={8} />
          </div>
        </ActionForm>
      </div>
      <p className="mt-4 text-center text-sm text-slate-600">
        Ro'yxatdan o'tganmisiz? <Link className="link" href="/login">Kirish</Link>
      </p>
    </main>
  );
}
