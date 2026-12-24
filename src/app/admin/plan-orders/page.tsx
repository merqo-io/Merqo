import { notFound } from "next/navigation";
import { ElevatedCard, EmptyState, PageHeader, formatMoney } from "@merqo/ui";
import { Badge } from "@merqo/ui/primitives";
import { requireMerqoTeam } from "@/lib/team";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { listRecentOrders, vendorEmail } from "@/lib/plan-orders/store";
import { isStuckGrant } from "@/lib/plan-orders/service";
import { CLOSED_AS_REFUNDED } from "@/lib/plan-orders/problems";
import { PagedList } from "../paged-list";
import { OrderButtons } from "./order-buttons";
import { intervalLabel, planLabel, shortRef, statusLabel } from "./order-label";

export const revalidate = 0;

export const metadata = { title: "Plan orders" };

const RECENT = 200;

const STATUS_VARIANT: Record<string, "success" | "warning" | "muted"> = {
  pending: "muted",
  paid_claimed: "warning",
  confirmed: "warning",
  granted: "success",
  cancelled: "muted",
};

function ProblemLine({ problem }: { problem: string | null }) {
  if (!problem) return null;
  if (problem === CLOSED_AS_REFUNDED) {
    return <p className="text-xs text-muted-foreground">Closed as refunded.</p>;
  }
  return <p className="text-xs text-destructive">Needs attention: {problem}</p>;
}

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
        {orders.length >= RECENT ? ` Showing the latest ${RECENT} orders.` : ""}
      </PageHeader>

      {orders.length === 0 ? (
        <EmptyState size="compact" title="No plan orders yet." />
      ) : (
        <PagedList className="space-y-3">
          {orders.map((o) => (
            <ElevatedCard
              as="li"
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {emails.get(o.vendorId) ?? o.vendorId} ·{" "}
                  {planLabel(o.planSlug)} ·{" "}
                  {intervalLabel(o.planSlug, o.interval)
                    ? `${intervalLabel(o.planSlug, o.interval)} · `
                    : ""}
                  {formatMoney(o.amountCents)}
                  {o.founder ? (
                    <Badge variant="outline" className="ml-2 font-normal">
                      Founder
                    </Badge>
                  ) : null}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                  <Badge variant={STATUS_VARIANT[o.status] ?? "muted"}>
                    {statusLabel(o.status)}
                  </Badge>
                  <span>
                    created {o.createdAt.slice(0, 10)}
                    {o.grantRef ? ` · grant ${shortRef(o.grantRef)}` : ""}
                    {o.grantedBy ? ` · granted by ${o.grantedBy}` : ""}
                  </span>
                </p>
                {isStuckGrant(o) ? (
                  <p className="text-xs text-destructive">
                    Paid, but the grant did not finish. Retry it.
                  </p>
                ) : null}
                <ProblemLine problem={o.problem} />
              </div>
              <OrderButtons
                id={o.id}
                open={["pending", "paid_claimed", "confirmed"].includes(
                  o.status,
                )}
                stuck={isStuckGrant(o)}
                confirmable={o.status === "paid_claimed"}
                cancellable={["pending", "paid_claimed"].includes(o.status)}
                closable={
                  o.status === "confirmed" && (!o.grantedAt || isStuckGrant(o))
                }
              />
            </ElevatedCard>
          ))}
        </PagedList>
      )}
    </main>
  );
}
