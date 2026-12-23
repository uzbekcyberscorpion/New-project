import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { ProductFields } from "@/components/product-fields";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { money } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { listProducts } from "@/server/catalog";
import { can } from "@/server/permissions";
import { createProductAction } from "./actions";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string; all?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rows = await listProducts(user.ctx, { q: sp.q, includeInactive: sp.all === "1" });
  const canManage = can(user.ctx.role, "catalog.manage");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Tovarlar" />
      {canManage && (
        <details className="card">
          <summary className="cursor-pointer font-medium">+ Yangi tovar qo'shish</summary>
          <div className="mt-4">
            <ActionForm action={createProductAction} resetOnSuccess>
              <ProductFields />
            </ActionForm>
          </div>
        </details>
      )}
      <form className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-64 sm:max-w-md">
          <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true">
            <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input name="q" defaultValue={sp.q} placeholder="Nomi, artikul yoki shtrix-kod" className="input pl-9" aria-label="Tovar qidirish" />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="all" value="1" defaultChecked={sp.all === "1"} className="h-4 w-4 accent-blue-600" /> Nofaollar ham</label>
        <button className="btn-secondary">Qidirish</button>
      </form>

      {rows.length ? (
        <>
          <p className="muted -mb-3">{rows.length} ta tovar</p>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/products/${p.id}`}
                  className={`card group flex h-full items-start gap-3 transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg ${p.active ? "" : "opacity-60"}`}
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 text-lg font-bold uppercase text-white shadow-md shadow-blue-600/20">
                    {p.name.trim().charAt(0) || "?"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900 group-hover:text-blue-700">{p.name}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">{p.sku}</span>
                      <span className="text-slate-500">{p.unit}</span>
                      {!p.active && <Badge>Nofaol</Badge>}
                    </span>
                    <span className="mt-3 grid grid-cols-2 gap-2">
                      <span className="rounded-xl bg-blue-50 px-2.5 py-1.5">
                        <span className="block text-[11px] font-medium uppercase tracking-wide text-blue-700/80">Chakana</span>
                        <span className="block truncate font-bold tabular-nums text-slate-900">{money(p.retailPrice)}</span>
                      </span>
                      <span className="rounded-xl bg-slate-50 px-2.5 py-1.5">
                        <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-500">Ulgurji</span>
                        <span className="block truncate font-bold tabular-nums text-slate-900">{money(p.wholesalePrice)}</span>
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="card"><Empty>Tovar topilmadi</Empty></div>
      )}
    </div>
  );
}
