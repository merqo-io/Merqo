import { notFound } from "next/navigation";
import { PageHeader, formatMoney } from "@merqo/ui";
import { requireMerqoTeam } from "@/lib/team";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { listRecentOrders, vendorEmail } from "@/lib/plan-orders/store";
import { isStuckGrant } from "@/lib/plan-orders/service";
import { OrderButtons } from "./order-buttons";
import { intervalLabel } from "./order-label";

export const revalidate = 0;

export const metadata = { title: "Plan orders" };

const RECENT = 50;

export default async function PlanOrdersPage() {
  await requireMerqoTeam();
  if (!planOrdersEnabled()) notFound();
  const orders = await listRecentOrders(RECENT);
  const ids = [...new Set(orders.map((o) => o.vendorId))];
  const emails = new Map(
    await Promise.all(
      ids.map(
        async (id) => [id, await vendorEmail(id).catch(() => null)] as const,
      ),
    ),
  );

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-5 py-8">
      <PageHeader eyebrow="Admin" title="Plan orders">
        Vendor PayNow orders. When a vendor marks an order paid, check your bank
        app, then confirm it here to grant the plan.
      </PageHeader>

      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">No plan orders yet.</p>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {emails.get(o.vendorId) ?? o.vendorId} · {o.planSlug} ·{" "}
                  {intervalLabel(o.planSlug, o.interval)
                    ? `${intervalLabel(o.planSlug, o.interval)} · `
                    : ""}
                  {formatMoney(o.amountCents)}
                  {o.founder ? (
                    <span className="ml-2 rounded-full border px-2 py-0.5 text-xs font-normal">
                      Founder
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {o.status.replace("_", " ")} · created{" "}
                  {o.createdAt.slice(0, 10)}
                  {o.grantRef ? ` · grant ${o.grantRef}` : ""}
                  {o.grantedBy ? ` · granted by ${o.grantedBy}` : ""}
                </p>
                {isStuckGrant(o) ? (
                  <p className="text-xs text-destructive">
                    Paid, but the grant did not finish. Retry it.
                  </p>
                ) : null}
                {o.problem ? (
                  <p className="text-xs text-destructive">
                    Needs attention: {o.problem}
                  </p>
                ) : null}
              </div>
              <OrderButtons
                id={o.id}
                open={["pending", "paid_claimed", "confirmed"].includes(
                  o.status,
                )}
                stuck={isStuckGrant(o)}
                confirmable={o.status === "paid_claimed"}
                cancellable={["pending", "paid_claimed"].includes(o.status)}
              />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
