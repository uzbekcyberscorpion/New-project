import { Icon } from "./icons";
import Link from "next/link";

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1>{title}</h1>
        <span className="mt-1.5 block h-1 w-12 rounded-full bg-gradient-to-r from-lime to-blue-500" aria-hidden="true" />
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function LinkButton({ href, children, variant = "primary" }: { href: string; children: React.ReactNode; variant?: "primary" | "secondary" }) {
  return (
    <Link href={href} className={variant === "primary" ? "btn-primary" : "btn-secondary"}>
      {children}
    </Link>
  );
}

const TONES = {
  gray: "bg-slate-100 text-slate-700",
  blue: "bg-blue-100 text-blue-700",
  green: "bg-green-100 text-green-700",
  yellow: "bg-amber-100 text-amber-800",
  red: "bg-red-100 text-red-700",
  purple: "bg-purple-100 text-purple-700",
} as const;

export function Badge({ tone = "gray", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={`badge ${TONES[tone]}`}>{children}</span>;
}

export function Empty({ children = "Hozircha ma'lumot yo'q" }: { children?: React.ReactNode }) {
  return <p className="flex flex-col items-center gap-2 py-8 text-center text-sm text-slate-500"><Icon name="box" className="h-7 w-7 text-slate-300" />{children}</p>;
}

const ACCENTS = {
  violet: { chip: "bg-blue-100 text-blue-700", bar: "from-blue-400 to-blue-600" },
  amber: { chip: "bg-amber-100 text-amber-700", bar: "from-amber-400 to-amber-500" },
  red: { chip: "bg-red-100 text-red-700", bar: "from-red-400 to-red-600" },
  sky: { chip: "bg-purple-100 text-purple-700", bar: "from-sky-400 to-purple-700" },
  green: { chip: "bg-green-100 text-green-700", bar: "from-green-600 to-green-700" },
} as const;

export function Stat({
  label,
  value,
  hint,
  tone,
  icon,
  accent = "violet",
  variant = "plain",
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "green" | "red";
  icon?: string;
  accent?: keyof typeof ACCENTS;
  variant?: "plain" | "hero";
}) {
  if (variant === "hero") {
    return (
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-ink-800 via-ink-700 to-blue-700 p-5 text-white shadow-xl shadow-ink-900/25 sm:col-span-2 sm:p-6">
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-white/75">{label}</div>
            <div className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums">{value}</div>
            {hint ? <div className="mt-2 text-sm text-white/75">{hint}</div> : null}
          </div>
          {icon && <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-lime text-ink-900 shadow-lg shadow-black/20"><Icon name={icon} className="h-6 w-6" /></span>}
        </div>
        <div className="naqsh absolute inset-0" aria-hidden="true" />
        <div className="absolute -bottom-16 -right-10 h-48 w-48 rounded-full bg-lime/25 blur-3xl" aria-hidden="true" />
        <div className="absolute -left-10 -top-16 h-40 w-40 rounded-full bg-blue-400/25 blur-3xl" aria-hidden="true" />
      </div>
    );
  }
  const a = ACCENTS[accent];
  const color = tone === "green" ? "text-green-700" : tone === "red" ? "text-red-700" : "text-slate-900";
  return (
    <div className="card relative overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
      <span className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${a.bar}`} aria-hidden="true" />
      <div className="flex items-start gap-3">
        {icon && <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${a.chip}`}><Icon name={icon} /></span>}
        <div className="min-w-0">
          <div className="muted">{label}</div>
          <div className={`mt-0.5 text-xl font-bold tabular-nums ${color}`}>{value}</div>
          {hint ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
        </div>
      </div>
    </div>
  );
}

export function TableWrap({ children }: { children: React.ReactNode }) {
  return <div className="card overflow-x-auto p-0">{children}</div>;
}
