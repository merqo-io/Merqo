import { requireMerqoTeam } from "@/lib/team";
import { hasActiveVendorAccess } from "@/lib/vendor";
import { getAvatarUrl } from "@/lib/account";
import { DashboardNav } from "@/components/dashboard-nav";
import { AdminSecondaryNav } from "@/components/admin-secondary-nav";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { Footer } from "@/components/landing/footer";

const ADMIN_LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/vendors", label: "Vendors" },
  { href: "/admin/requests", label: "Requests" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/print-jobs", label: "Print jobs" },
];

// The shared account menu takes one extra link and a "Switch kits" group, so
// the occasional places sit in a quiet row under the nav instead.
const BASE_SECONDARY_LINKS = [
  { href: "/admin/team", label: "Team" },
  { href: "/admin/feedback", label: "Feedback" },
  { href: "/admin/activity", label: "Activity" },
  { href: "/admin/billing", label: "Billing" },
];

const PLAN_ORDERS_LINK = { href: "/admin/plan-orders", label: "Plan orders" };

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Gate every /admin route once here; child pages re-derive the user cheaply.
  const { user } = await requireMerqoTeam();
  const canSwitch = user.email
    ? await hasActiveVendorAccess(user.email)
    : false;

  return (
    <div className="flex min-h-screen flex-col">
      {/* `contents`: a sticky header needs the full-height parent as its box. */}
      <div className="contents print:hidden">
        <DashboardNav
          homeHref="/admin"
          homeLabel="Merqo admin home"
          badge="Admin"
          // Four links still crowd the bar at md width, so collapse until lg.
          collapseBelow="lg"
          navLinks={ADMIN_LINKS}
          accountLabel={user.email ?? ""}
          avatarUrl={getAvatarUrl(user)}
          switchTo={
            canSwitch
              ? { href: "/dashboard", label: "View vendor dashboard" }
              : undefined
          }
        />
        <AdminSecondaryNav
          links={
            planOrdersEnabled()
              ? [...BASE_SECONDARY_LINKS, PLAN_ORDERS_LINK]
              : BASE_SECONDARY_LINKS
          }
        />
      </div>
      <div className="w-full flex-1">{children}</div>
      <div className="contents print:hidden">
        <Footer showSignIn={false} />
      </div>
    </div>
  );
}
