import { Nav, type NavItem } from "@/components/nav";
import { requireUser } from "@/lib/session";
import { can, type Permission, ROLE_LABELS } from "@/server/permissions";
import { logoutAction } from "../(auth)/actions";

const ITEMS: (NavItem & { perm?: Permission })[] = [
  { href: "/", label: "Bosh sahifa", perm: "reports.view" },
  { href: "/sales/new", label: "Yangi sotuv", perm: "sales.create" },
  { href: "/sales", label: "Sotuvlar" },
  { href: "/shipments", label: "Partiyalar (import)" },
  { href: "/stock", label: "Ombor", perm: "stock.view" },
  { href: "/products", label: "Tovarlar" },
  { href: "/customers", label: "Mijozlar va qarzlar" },
  { href: "/suppliers", label: "Ta'minotchilar" },
  { href: "/cash", label: "Kassa va to'lovlar", perm: "payments.manage" },
  { href: "/settings", label: "Sozlamalar" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const items = ITEMS.filter((i) => !i.perm || can(user.ctx.role, i.perm)).map(({ href, label }) => ({ href, label }));
  return (
    <div className="lg:flex">
      <Nav items={items} orgName={user.orgName} userName={user.fullName} roleLabel={ROLE_LABELS[user.ctx.role]} logout={logoutAction} />
      <main className="min-w-0 flex-1 p-4 lg:p-6">{children}</main>
    </div>
  );
}
