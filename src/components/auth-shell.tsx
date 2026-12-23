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
      <a href="/download/Ozbekona.apk" download="Ozbekona.apk" className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/10">
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-lime" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
        Android ilovasini yuklab olish
      </a>
      {footer && <p className="mt-5 text-center text-sm text-white/80 [&_a]:font-semibold [&_a]:text-lime [&_a]:underline">{footer}</p>}
    </main>
  );
}
