import Link from "next/link";

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1>{title}</h1>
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
  return <p className="py-8 text-center text-sm text-slate-500">{children}</p>;
}

export function Stat({
  label,
  value,
  hint,
  tone,
  variant = "plain",
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "green" | "red";
  variant?: "plain" | "hero";
}) {
  if (variant === "hero") {
    return (
      <div className="girih relative overflow-hidden rounded-2xl sm:col-span-2 bg-gradient-to-br from-lapis-800 via-lapis-700 to-blue-700 p-5 text-white shadow-lg shadow-lapis-900/20">
        <div className="text-sm font-medium text-white/75">{label}</div>
        <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
        {hint ? <div className="mt-1 text-xs text-white/70">{hint}</div> : null}
        <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-saffron/30 blur-2xl" aria-hidden="true" />
      </div>
    );
  }
  const color = tone === "green" ? "text-green-700" : tone === "red" ? "text-red-700" : "text-slate-900";
  const bar = tone === "green" ? "bg-green-600" : tone === "red" ? "bg-red-600" : "bg-blue-500";
  return (
    <div className="card relative overflow-hidden pl-5">
      <span className={`absolute inset-y-3 left-0 w-1 rounded-r-full ${bar}`} aria-hidden="true" />
      <div className="muted">{label}</div>
      <div className={`mt-1 text-xl font-bold tabular-nums ${color}`}>{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
    </div>
  );
}

export function TableWrap({ children }: { children: React.ReactNode }) {
  return <div className="card overflow-x-auto p-0">{children}</div>;
}
