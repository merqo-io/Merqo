import { formatMoney } from "@merqo/ui";
import { loadPlanCatalog } from "@/lib/pricing/catalog";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { orderAmountCents } from "@/lib/plan-orders/service";
import { listOwnOrders, type PlanOrder } from "@/lib/plan-orders/store";
import { PayByPayNowButton } from "./pay-by-paynow-button";

const STATUS_COPY: Record<PlanOrder["status"], string> = {
  pending: "Waiting for your payment",
  paid_claimed: "Payment reported, waiting for confirmation",
  confirmed: "Payment confirmed, activating",
  granted: "Active",
  cancelled: "Cancelled",
  expired: "Expired",
};

function planLabel(slug: string): string {
  return slug.replace(/_/g, " ");
}

/** Plans the vendor can pay for by PayNow. Renders nothing while the flag is
 *  off or when a read fails, so the dashboard never breaks over it. */
export async function PlanOrdersSection() {
  if (!planOrdersEnabled()) return null;
  let plans: { slug: string; cents: number }[] = [];
  let orders: PlanOrder[] = [];
  try {
    [plans, orders] = await Promise.all([
      loadPlanCatalog().then((catalog) =>
        catalog.flatMap((p) => {
          const cents = orderAmountCents(p);
          return cents === null ? [] : [{ slug: p.slug, cents }];
        }),
      ),
      listOwnOrders(),
    ]);
  } catch (err) {
    console.error("plan orders section failed", err);
    return null;
  }
  if (plans.length === 0) return null;
  const open = orders.filter((o) =>
    ["pending", "paid_claimed", "confirmed"].includes(o.status),
  );

  return (
    <section className="mt-10 border-t pt-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Pay for a plan
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        Pay by PayNow. The payment goes to the account holder named on the pay
        page, and your plan starts once they confirm it.
      </p>
      <ul className="mt-4 space-y-3">
        {plans.map((p) => (
          <li
            key={p.slug}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm"
          >
            <span className="font-medium capitalize">
              {planLabel(p.slug)}{" "}
              <span className="font-normal text-muted-foreground">
                {formatMoney(p.cents)}
              </span>
            </span>
            <PayByPayNowButton planSlug={p.slug} />
          </li>
        ))}
      </ul>
      {open.length > 0 && (
        <ul className="mt-4 space-y-1 text-xs text-muted-foreground">
          {open.map((o) => (
            <li key={o.id}>
              <span className="capitalize">{planLabel(o.planSlug)}</span>:{" "}
              {STATUS_COPY[o.status]}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
