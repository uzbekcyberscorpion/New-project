"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import "./print-button"; // Window.KarvonboshiApp turi
import { Icon, Logo } from "./icons";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Telefondagi pastki panelda ko'rsatilsinmi */
  tab?: boolean;
}

export function Nav({ items, orgName, userName, roleLabel, logout }: { items: NavItem[]; orgName: string; userName: string; roleLabel: string; logout: () => Promise<void> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(!!window.KarvonboshiApp), []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  // Eng aniq mos keladigan bitta bo'lim belgilanadi (masalan, /sales/new uchun "Yangi sotuv")
  const matches = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  const best = items.filter((i) => matches(i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const tabs = items.filter((i) => i.tab).slice(0, 4);
  const moreActive = !!best && !tabs.some((t) => t.href === best);

  const footer = (
    <div className="border-t border-white/10 p-4 text-sm">
      <div className="font-semibold text-white">{userName}</div>
      <div className="text-white/60">{roleLabel}</div>
      {inApp && (
        <button type="button" onClick={() => window.KarvonboshiApp?.changeServer()} className="mt-3 inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-white/80 hover:bg-white/10 hover:text-white">
          <Icon name="gear" className="h-4 w-4" /> Server manzili
        </button>
      )}
      <form action={logout} className={inApp ? "" : "mt-3"}>
        <button className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-white/80 hover:bg-white/10 hover:text-white" type="submit">
          <Icon name="logout" className="h-4 w-4" /> Chiqish
        </button>
      </form>
    </div>
  );

  const list = (
    <nav className="flex flex-col gap-1 p-3">
      {items.map((i) => {
        const on = i.href === best;
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={on ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition ${on ? "bg-blue-500 font-semibold text-white shadow-lg shadow-black/20" : "text-white/75 hover:bg-white/10 hover:text-white"}`}
          >
            <Icon name={i.icon} className={`h-5 w-5 ${on ? "text-white" : "text-blue-300"}`} />
            {i.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Kompyuter: yon menyu */}
      <aside className="girih sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-lapis-800 lg:flex">
        <Link href="/" className="flex items-center gap-3 px-5 py-5">
          <Logo />
          <div className="min-w-0">
            <div className="text-lg font-extrabold leading-tight tracking-tight text-white">Karvonboshi</div>
            <div className="truncate text-xs text-white/60">{orgName}</div>
          </div>
        </Link>
        <div className="flex-1 overflow-y-auto">{list}</div>
        {footer}
      </aside>

      {/* Telefon: yuqori panel */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] backdrop-blur lg:hidden print:hidden">
        <Link href="/" aria-label="Bosh sahifa"><Logo className="h-9 w-9" /></Link>
        <div className="min-w-0 flex-1">
          <div className="font-extrabold leading-tight tracking-tight">Karvonboshi</div>
          <div className="truncate text-xs text-slate-500">{orgName}</div>
        </div>
      </header>

      {/* Telefon: pastki panel */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden" aria-label="Asosiy bo'limlar">
        <ul className="mx-auto flex max-w-xl">
          {tabs.map((t) => {
            const on = t.href === best && !open;
            return (
              <li key={t.href} className="flex-1">
                <Link href={t.href} aria-current={on ? "page" : undefined} className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${on ? "text-blue-700" : "text-slate-500"}`}>
                  <span className={`grid h-8 w-14 place-items-center rounded-full transition ${on ? "bg-blue-100" : ""}`}><Icon name={t.icon} /></span>
                  {t.label.split(" ")[0]}
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={`flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold ${open || moreActive ? "text-blue-700" : "text-slate-500"}`}>
              <span className={`grid h-8 w-14 place-items-center rounded-full transition ${open || moreActive ? "bg-blue-100" : ""}`}><Icon name={open ? "close" : "menu"} /></span>
              Menyu
            </button>
          </li>
        </ul>
      </nav>

      {/* Telefon: to'liq menyu */}
      {open && (
        <div className="fixed inset-0 z-20 lg:hidden">
          <button className="absolute inset-0 bg-slate-900/40" aria-label="Yopish" onClick={() => setOpen(false)} />
          <div className="girih absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl bg-lapis-800 pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-white/25" />
            {list}
            {footer}
          </div>
        </div>
      )}
    </>
  );
}
