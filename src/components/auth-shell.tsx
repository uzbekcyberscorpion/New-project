import { Logo } from "./icons";

/** Kirish va ro'yxatdan o'tish sahifalari uchun umumiy ko'rinish. */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <main className="relative isolate flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-ink-900 via-ink-800 to-blue-800 px-4 py-10">
      <div className="naqsh pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />
      <div className="mb-6 flex items-center gap-3 text-white">
        <Logo className="h-12 w-12" />
        <div>
          <div className="text-2xl font-extrabold tracking-tight">O‘zbekona</div>
          <div className="text-sm text-white/70">Savdo va ombor — o‘zbekona tartibda</div>
        </div>
      </div>
      <div className="card w-full max-w-md p-6">
        <h1 className="mb-1 text-xl">{title}</h1>
        {subtitle && <p className="muted mb-4">{subtitle}</p>}
        <div className={subtitle ? "" : "mt-4"}>{children}</div>
      </div>
      {footer && <p className="mt-5 text-center text-sm text-white/80 [&_a]:font-semibold [&_a]:text-lime [&_a]:underline">{footer}</p>}
    </main>
  );
}
