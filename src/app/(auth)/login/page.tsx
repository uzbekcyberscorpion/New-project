import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { getCurrentUser } from "@/lib/session";
import { loginAction } from "../actions";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-4">
      <div className="card">
        <h1 className="mb-4">Tizimga kirish</h1>
        <ActionForm action={loginAction} submitLabel="Kirish" submitClassName="btn-primary w-full">
          <div className="field">
            <label htmlFor="login">Login</label>
            <input id="login" name="login" className="input" autoComplete="username" required autoFocus />
          </div>
          <div className="field">
            <label htmlFor="password">Parol</label>
            <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
          </div>
        </ActionForm>
      </div>
      <p className="mt-4 text-center text-sm text-slate-600">
        Kompaniyangiz hali ro'yxatdan o'tmaganmi? <Link className="link" href="/register">Ro'yxatdan o'tish</Link>
      </p>
    </main>
  );
}
