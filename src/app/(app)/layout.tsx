import { Nav, type NavItem } from "@/components/nav";
import { requireUser } from "@/lib/session";
import { can, type Permission, ROLE_LABELS } from "@/server/permissions";
import { logoutAction } from "../(auth)/actions";

const ITEMS: (NavItem & { perm?: Permission })[] = [
  { href: "/", label: "Bosh sahifa", icon: "home", perm: "reports.view", tab: true },
  { href: "/sales/new", label: "Yangi sotuv", icon: "plus", perm: "sales.create", tab: true },
  { href: "/sales", label: "Sotuvlar", icon: "receipt" },
  { href: "/shipments", label: "Partiyalar (import)", icon: "ship" },
  { href: "/stock", label: "Ombor", icon: "box", perm: "stock.view", tab: true },
  { href: "/products", label: "Tovarlar", icon: "tag" },
  { href: "/customers", label: "Mijozlar va qarzlar", icon: "users", tab: true },
  { href: "/suppliers", label: "Ta'minotchilar", icon: "factory" },
  { href: "/cash", label: "Kassa va to'lovlar", icon: "wallet", perm: "payments.manage" },
  { href: "/settings", label: "Sozlamalar", icon: "gear" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const items = ITEMS.filter((i) => !i.perm || can(user.ctx.role, i.perm));
  return (
    <div className="lg:flex">
      <Nav items={items} orgName={user.orgName} userName={user.fullName} roleLabel={ROLE_LABELS[user.ctx.role]} logout={logoutAction} />
      <main className="min-w-0 flex-1 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-4 lg:p-8">{children}</main>
    </div>
  );
}
