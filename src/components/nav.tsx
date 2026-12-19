"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export interface NavItem {
  href: string;
  label: string;
}

export function Nav({ items, orgName, userName, roleLabel, logout }: { items: NavItem[]; orgName: string; userName: string; roleLabel: string; logout: () => Promise<void> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  // Eng aniq mos keladigan bitta bo'lim belgilanadi (masalan, /sales/new uchun "Sotuvlar" emas, "Yangi sotuv")
  const matches = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  const best = items.filter((i) => matches(i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const active = (href: string) => href === best;
  return (
    <>
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <span className="font-semibold">{orgName}</span>
        <button className="btn-secondary btn-sm" onClick={() => setOpen((o) => !o)} aria-label="Menyu">
          ☰ Menyu
        </button>
      </header>
      <aside
        className={`${open ? "block" : "hidden"} fixed inset-0 top-[53px] z-10 overflow-y-auto border-r border-slate-200 bg-white lg:sticky lg:top-0 lg:block lg:h-screen lg:w-60 lg:shrink-0`}
      >
        <div className="hidden border-b border-slate-200 px-4 py-4 lg:block">
          <div className="font-semibold">{orgName}</div>
        </div>
        <nav className="flex flex-col gap-0.5 p-2">
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              onClick={() => setOpen(false)}
              className={`rounded-lg px-3 py-2 text-sm ${active(i.href) ? "bg-blue-50 font-medium text-blue-700" : "text-slate-700 hover:bg-slate-100"}`}
            >
              {i.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-sm">
          <div className="font-medium">{userName}</div>
          <div className="text-slate-500">{roleLabel}</div>
          <form action={logout} className="mt-2">
            <button className="link text-sm" type="submit">Chiqish</button>
          </form>
        </div>
      </aside>
    </>
  );
}
