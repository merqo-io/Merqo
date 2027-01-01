import { ElevatedCard, formatMoney } from "@merqo/ui";
import { ShowMoreList } from "@/components/dashboard/show-more-list";
import { loadPlanCatalog } from "@/lib/pricing/catalog";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { loadFounderOffer } from "@/lib/entitlements/founder-offer";
import {
  founderPricingFor,
  type FounderPricing,
} from "@/lib/entitlements/founder-pricing";
import { subscriptionPhase } from "@/lib/entitlements/lifecycle";
import {
  loadVendorSubscriptions,
  type SubscriptionRow,
} from "@/lib/entitlements/store";
import { orderAmountCents } from "@/lib/plan-orders/service";
import { PAYMENT_REJECTED } from "@/lib/plan-orders/problems";
import {
  earlyRenewalCopy,
  renewalState,
  sgDate,
  type RenewalState,
} from "@/lib/plan-orders/renewal";
import {
  listActivePasses,
  listOwnOrders,
  periodStartSupported,
  type ActivePass,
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

/** Open orders, plus a rejected one while it is the latest for its plan. */
function listedOrders(orders: PlanOrder[]): PlanOrder[] {
  return orders.filter(
    (o, i) =>
      ["pending", "paid_claimed", "confirmed"].includes(o.status) ||
      (o.problem === PAYMENT_REJECTED &&
        orders.findIndex((other) => other.planSlug === o.planSlug) === i),
  );
}

function statusCopy(order: PlanOrder): string {
  return order.problem === PAYMENT_REJECTED
    ? "Payment not found"
    : STATUS_COPY[order.status];
}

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
  pricing: FounderPricing;
  kind: string;
  durationDays: number | null;
};

function readNow() {
  return Date.now();
}

/** What a granted subscription order still gives, worded by its phase. These
 *  plans are paid by hand, so nothing here says they renew by themselves. */
function subscriptionLine(
  sub: SubscriptionRow,
  planSlug: string,
  nowMs: number,
): string {
  const cadence = sub.interval === "year" ? "yearly" : "monthly";
  const name = `${planLabel(planSlug)}, ${cadence}`;
  const phase = subscriptionPhase(sub, nowMs);
  switch (phase.kind) {
    case "active":
      return `${name}, active until ${sgDate(sub.currentPeriodEnd)}`;
    case "grace":
      return `${name}, renewal due`;
    case "paused":
      return `${name}, paused until ${sgDate(phase.endsOn)}`;
    default:
      return `${name}, ended ${sgDate(sub.currentPeriodEnd)}`;
  }
}

/** `canRenew` is false while a renewal would be refused at the server, so the
 *  text then asks for nothing. */
function renewalCopy(state: RenewalState, canRenew: boolean): string | null {
  switch (state.kind) {
    case "contact":
      return "Contact us to change or renew this plan.";
    case "early":
      return canRenew
        ? earlyRenewalCopy(state.endMs, state.opensMs)
        : `Active until ${sgDate(state.endMs)}.`;
    case "due": {
      const until = `Active until ${sgDate(state.endMs)}.`;
      return canRenew ? `${until} Renew now to keep it going.` : until;
    }
    case "grace":
      return `Renewal due. Your plan stays on until ${sgDate(state.graceEndMs)}.`;
    case "ended":
      return `Your plan ended on ${sgDate(state.endMs)}.`;
    default:
      return null;
  }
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
  let subs: SubscriptionRow[] = [];
  let spotsLeft = 0;
  let canRenew = true;
  const nowMs = readNow();
  const stateOf = (p: { slug: string; kind: string }): RenewalState =>
    p.kind === "event_pass"
      ? { kind: "none" }
      : renewalState(subs, p.slug, nowMs);
  try {
    const [catalog, ownOrders, ownSubs, offer] = await Promise.all([
      loadPlanCatalog(),
      listOwnOrders(),
      loadVendorSubscriptions(vendorId),
      loadFounderOffer(nowMs),
    ]);
    orders = ownOrders;
    subs = ownSubs;
    spotsLeft = offer.spotsLeft;
    plans = catalog.flatMap((p): PlanRow[] => {
      const pricing =
        p.kind === "event_pass"
          ? null
          : founderPricingFor(p, offer.open, ownSubs);
      const founder = pricing !== null;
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
          pricing,
          kind: p.kind,
          durationDays: p.eventPass?.durationDays ?? null,
        },
      ];
    });
    if (plans.some((p) => stateOf(p).kind !== "none")) {
      canRenew = await periodStartSupported();
    }
  } catch (err) {
    console.error("plan orders section failed", err);
    return null;
  }
  if (plans.length === 0) return null;
  const listed = listedOrders(orders);
  // Renewals reuse the subscription row, so several orders can share one grant
  // reference. Orders arrive newest first and only the newest is shown.
  const byGrant = new Map<string, PlanOrder>();
  for (const o of orders) {
    if (o.status === "granted" && o.grantRef && !byGrant.has(o.grantRef)) {
      byGrant.set(o.grantRef, o);
    }
  }
  const liveSubs = new Map(
    subs.filter((s) => s.status === "active").map((s) => [s.id, s]),
  );
  let passes: ActivePass[] = [];
  try {
    passes = await listActivePasses(
      vendorId,
      [...byGrant.keys()].filter((ref) => !liveSubs.has(ref)),
    );
  } catch (err) {
    console.error("plan passes read failed", err);
  }
  // A granted order whose pass or plan has ended for good drops out.
  const active: { id: string; line: string }[] = [];
  const runningPassSlugs = new Set<string>();
  for (const [ref, o] of byGrant) {
    const sub = liveSubs.get(ref);
    const pass = passes.find((p) => p.grantRef === ref);
    if (sub) {
      active.push({ id: o.id, line: subscriptionLine(sub, o.planSlug, nowMs) });
    } else if (pass) {
      active.push({
        id: o.id,
        line: `Event Pass active until ${sgDate(pass.endsAt)}`,
      });
      runningPassSlugs.add(o.planSlug);
    }
  }
  const rows = plans.map((p) => {
    const state = stateOf(p);
    return {
      plan: p,
      note: renewalCopy(state, canRenew),
      payable:
        state.kind === "none" ||
        (canRenew && state.kind !== "early" && state.kind !== "contact"),
    };
  });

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
        {rows.map(({ plan: p, note, payable }) => (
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
              {p.pricing ? (
                <span className="block text-xs font-normal text-muted-foreground">
                  {`Founder price, locked in while you stay subscribed${p.pricing === "new" && spotsLeft > 0 ? " · Limited spots" : ""}`}
                </span>
              ) : null}
              {note ? (
                <span className="block text-xs font-normal text-muted-foreground">
                  {note}
                </span>
              ) : null}
            </span>
            {payable ? payActions(p, runningPassSlugs.has(p.slug)) : null}
          </ElevatedCard>
        ))}
      </ul>
      {(listed.length > 0 || active.length > 0) && (
        <ShowMoreList
          as="ul"
          limit={5}
          className="mt-4 space-y-1 text-xs text-muted-foreground"
        >
          {active.map(({ id, line }) => (
            <li key={id}>{line}</li>
          ))}
          {listed.map((o) => (
            <li key={o.id}>{`${planLabel(o.planSlug)}: ${statusCopy(o)}`}</li>
          ))}
        </ShowMoreList>
      )}
    </section>
  );
}
