import { ElevatedCard, formatMoney } from "@merqo/ui";
import { ShowMoreList } from "@/components/dashboard/show-more-list";
import { loadPlanCatalog } from "@/lib/pricing/catalog";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { loadFounderOffer } from "@/lib/entitlements/founder-offer";
import { founderEligible, orderAmountCents } from "@/lib/plan-orders/service";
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

function passLine(p: PlanRow): string {
  const money = formatMoney(p.cents);
  return p.durationDays === null
    ? `${money} per event`
    : `${money} per event, up to ${p.durationDays} days`;
}

type PlanRow = {
  slug: string;
  /** One-off price for an event pass, the monthly price otherwise. */
  cents: number;
  yearCents: number | null;
  founder: boolean;
  kind: string;
  durationDays: number | null;
};

function currentOffer() {
  return loadFounderOffer(Date.now());
}

function sgDate(iso: string): string {
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: "Asia/Singapore",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

function activeCopy(
  holding: ActiveHolding,
  planSlug: string,
  interval: PlanOrder["interval"],
): string {
  if (holding.kind === "event_pass") {
    return `Event Pass active until ${sgDate(holding.endsAt)}`;
  }
  const cadence = interval === "year" ? "yearly" : "monthly";
  return `${planLabel(planSlug)}, ${cadence}, renews ${sgDate(holding.endsAt)}`;
}

function payActions(p: PlanRow, running: boolean) {
  if (p.kind === "event_pass") {
    return running ? (
      <span className="text-xs text-muted-foreground">Running</span>
    ) : (
      <PayByPayNowButton planSlug={p.slug} />
    );
  }
  return (
    <span className="flex flex-wrap gap-4">
      <PayByPayNowButton
        planSlug={p.slug}
        interval="month"
        label={`Pay monthly (${formatMoney(p.cents)} a month)`}
      />
      {p.yearCents !== null ? (
        <PayByPayNowButton
          planSlug={p.slug}
          interval="year"
          label={`Pay yearly (${formatMoney(p.yearCents)} a year, 2 months free)`}
        />
      ) : null}
    </span>
  );
}

/** Plans the vendor can pay for by PayNow. Renders nothing while the flag is
 *  off or when a read fails, so the dashboard never breaks over it. */
export async function PlanOrdersSection({ vendorId }: { vendorId: string }) {
  if (!planOrdersEnabled()) return null;
  let plans: PlanRow[] = [];
  let orders: PlanOrder[] = [];
  let spotsLeft = 0;
  let cap = 0;
  try {
    [plans, orders] = await Promise.all([
      loadPlanCatalog().then((catalog) =>
        Promise.all(
          catalog.map(async (p): Promise<PlanRow[]> => {
            const founder =
              p.kind === "event_pass"
                ? false
                : await founderEligible(vendorId, p);
            const cents = orderAmountCents(p, "month", founder);
            if (cents === null) return [];
            return [
              {
                slug: p.slug,
                cents,
                yearCents:
                  p.kind === "event_pass"
                    ? null
                    : orderAmountCents(p, "year", founder),
                founder,
                kind: p.kind,
                durationDays: p.eventPass?.durationDays ?? null,
              },
            ];
          }),
        ).then((rows) => rows.flat()),
      ),
      listOwnOrders(),
    ]);
    if (plans.some((p) => p.founder)) {
      const offer = await currentOffer();
      spotsLeft = offer.spotsLeft;
      cap = offer.cap;
    }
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
          <ElevatedCard
            as="li"
            key={p.slug}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm"
          >
            <span className="font-medium">
              {planLabel(p.slug)}
              {p.kind === "event_pass" ? (
                <span className="font-normal text-muted-foreground">
                  {": "}
                  {passLine(p)}
                </span>
              ) : null}
              {p.founder ? (
                <span className="block text-xs font-normal text-muted-foreground">
                  {`Founder price, locked while you stay subscribed · ${spotsLeft} of ${cap} spots left`}
                </span>
              ) : null}
            </span>
            {payActions(p, runningPassSlugs.has(p.slug))}
          </ElevatedCard>
        ))}
      </ul>
      {(open.length > 0 || active.length > 0) && (
        <ShowMoreList
          as="ul"
          limit={5}
          className="mt-4 space-y-1 text-xs text-muted-foreground"
        >
          {active.map(({ order, holding }) => (
            <li key={order.id}>
              {activeCopy(holding, order.planSlug, order.interval)}
            </li>
          ))}
          {open.map((o) => (
            <li key={o.id}>
              {`${planLabel(o.planSlug)}: ${STATUS_COPY[o.status]}`}
            </li>
          ))}
        </ShowMoreList>
      )}
    </section>
  );
}
