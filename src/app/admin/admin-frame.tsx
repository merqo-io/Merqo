"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu, AdminShell, adminTabs } from "@merqo/ui";
import { Wordmark } from "@/components/brand/wordmark";
import { accountMenuProps } from "@/components/dashboard-nav";
import { admin } from "@/lib/admin-manifest";

export const ADMIN_TABS = adminTabs(admin);

/**
 * Feeds `usePathname()` and the account menu to the shared AdminShell. The
 * layout stays a Server Component, so its gate and flag reach this as props.
 */
export function AdminFrame({
  accountLabel,
  avatarUrl,
  canSwitch,
  planOrders,
  footer,
  children,
}: {
  accountLabel: string;
  avatarUrl: string | null;
  canSwitch: boolean;
  planOrders: boolean;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <div className="flex min-h-screen flex-col">
      {/* The shell has no print prop, so its header and tab bar are hidden here. */}
      <AdminShell
        className="min-h-0 flex-1 print:[&>div:has(>nav[aria-label='Admin_sections'])]:hidden print:[&>header]:hidden"
        wordmark={
          <Link
            href="/admin"
            aria-label="Merqo admin home"
            className="flex min-h-11 items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Wordmark className="text-3xl" />
          </Link>
        }
        tabs={
          planOrders
            ? ADMIN_TABS
            : ADMIN_TABS.filter((tab) => tab.id !== "plan-orders")
        }
        pathname={pathname}
        LinkComponent={Link}
        account={
          <AccountMenu
            {...accountMenuProps({
              accountLabel,
              avatarUrl,
              switchTo: canSwitch
                ? { href: "/dashboard", label: "View vendor dashboard" }
                : undefined,
            })}
          />
        }
      >
        {children}
      </AdminShell>
      <div className="contents print:hidden">{footer}</div>
    </div>
  );
}
