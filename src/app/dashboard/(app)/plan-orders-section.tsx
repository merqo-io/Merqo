import { formatMoney } from "@merqo/ui";
import { loadPlanCatalog } from "@/lib/pricing/catalog";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { orderAmountCents } from "@/lib/plan-orders/service";
import {
  listActiveHoldings,
  listOwnOrders,
  type ActiveHolding,
  type PlanOrder,
} from "@/lib/plan-orders/store";
import { PayByPayNowButton } from "./pay-by-paynow-button";

const STATUS_COPY: Record<PlanOrder["status"], string> = {
  pending: "Waiting for your payment",
  paid_claimed: "Payment reported, waiting for confirmation",
  confirmed: "Payment confirmed, activating",
  granted: "Active",
  cancelled: "Cancelled",
  expired: "Expired",
};

// Display names the catalog uses; raw slugs are internal ("qkit" is sold as Pro).
const PLAN_NAMES: Record<string, string> = {
  qkit: "Pro",
  event_pass: "Event Pass",
};

function planLabel(slug: string): string {
  const named = PLAN_NAMES[slug];
  if (named) return named;
  const spaced = slug.replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// Plan orders only sell the monthly, non-founder price (see service.ts).
function priceLine(p: PlanRow): string {
  const money = formatMoney(p.cents);
  if (p.kind !== "event_pass") return `${money} a month`;
  return p.durationDays === null
    ? `${money} per event`
    : `${money} per event, up to ${p.durationDays} days`;
}

type PlanRow = {
  slug: string;
  cents: number;
  kind: string;
  durationDays: number | null;
};

function sgDate(iso: string): string {
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: "Asia/Singapore",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

function activeCopy(holding: ActiveHolding, planSlug: string): string {
  if (holding.kind === "event_pass") {
    return `Event Pass active until ${sgDate(holding.endsAt)}`;
  }
  return `${planLabel(planSlug)} plan active, renews ${sgDate(holding.endsAt)}`;
}

/** Plans the vendor can pay for by PayNow. Renders nothing while the flag is
 *  off or when a read fails, so the dashboard never breaks over it. */
export async function PlanOrdersSection() {
  if (!planOrdersEnabled()) return null;
  let plans: PlanRow[] = [];
  let orders: PlanOrder[] = [];
  try {
    [plans, orders] = await Promise.all([
      loadPlanCatalog().then((catalog) =>
        catalog.flatMap((p) => {
          const cents = orderAmountCents(p);
          return cents === null
            ? []
            : [
                {
                  slug: p.slug,
                  cents,
                  kind: p.kind,
                  durationDays: p.eventPass?.durationDays ?? null,
                },
              ];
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
  // Orders are RLS-scoped to the vendor, so their own vendorId is the vendor.
  const granted = orders.filter((o) => o.status === "granted" && o.grantRef);
  let holdings: ActiveHolding[] = [];
  if (granted.length > 0) {
    try {
      holdings = await listActiveHoldings(
        granted[0].vendorId,
        granted.map((o) => o.grantRef as string),
      );
    } catch (err) {
      console.error("plan holdings read failed", err);
    }
  }
  // A granted order whose pass has ended has no holding, so it drops out.
  const active = granted.flatMap((o) => {
    const holding = holdings.find((h) => h.grantRef === o.grantRef);
    return holding ? [{ order: o, holding }] : [];
  });
  const runningPassSlugs = new Set(
    active
      .filter((a) => a.holding.kind === "event_pass")
      .map((a) => a.order.planSlug),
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
            <span className="font-medium">
              {planLabel(p.slug)}
              <span className="font-normal text-muted-foreground">
                {": "}
                {priceLine(p)}
              </span>
            </span>
            {runningPassSlugs.has(p.slug) ? (
              <span className="text-xs text-muted-foreground">Running</span>
            ) : (
              <PayByPayNowButton planSlug={p.slug} />
            )}
          </li>
        ))}
      </ul>
      {(open.length > 0 || active.length > 0) && (
        <ul className="mt-4 space-y-1 text-xs text-muted-foreground">
          {active.map(({ order, holding }) => (
            <li key={order.id}>{activeCopy(holding, order.planSlug)}</li>
          ))}
          {open.map((o) => (
            <li key={o.id}>
              {`${planLabel(o.planSlug)}: ${STATUS_COPY[o.status]}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
