import { loadPlanCatalog, type Plan } from "@/lib/pricing/catalog";
import { grantSubscription, mintEventPass } from "@/lib/entitlements/store";
import { syncVendorEntitlements } from "@/lib/entitlements/push";
import { createCheckout, lookupCheckout } from "@/lib/paykit/client";
import {
  claimGrant,
  findPendingOrder,
  getOrder,
  insertOrder,
  listOpenOrders,
  markGranted,
  releaseGrant,
  setCheckout,
  transition,
  vendorEmail,
  type PlanOrder,
} from "./store";

const DAY_MS = 86_400_000;
export const ORDER_TTL_DAYS = 7;

/** What the plan costs for one order, straight from the catalog; null when
 *  the plan cannot be bought this way. */
export function orderAmountCents(plan: Plan): number | null {
  if (!plan.active) return null;
  let cents = 0;
  if (plan.kind === "event_pass") cents = plan.eventPass?.minCents ?? 0;
  else if (["kit", "starter", "bundle"].includes(plan.kind)) {
    cents = plan.monthlyCents;
  }
  return cents > 0 ? cents : null;
}

export type StartResult =
  { ok: true; url: string } | { ok: false; error: string };

/** Create (or reuse) the vendor's pending order for a plan and return the
 *  hosted PayNow page. The order id is the paykit order reference, so a retry
 *  after a half-finished attempt replays the same checkout. */
export async function startPlanOrder(input: {
  vendorId: string;
  planSlug: string;
  returnUrl: string;
}): Promise<StartResult> {
  const plan = (await loadPlanCatalog()).find((p) => p.slug === input.planSlug);
  const amount = plan ? orderAmountCents(plan) : null;
  if (!plan || amount === null) {
    return { ok: false, error: "That plan is not available to order." };
  }
  let order = await findPendingOrder(input.vendorId, plan.slug);
  if (!order) {
    order =
      (await insertOrder({
        vendorId: input.vendorId,
        planSlug: plan.slug,
        amountCents: amount,
      })) ?? (await findPendingOrder(input.vendorId, plan.slug));
  }
  if (!order) return { ok: false, error: "Could not start that order." };

  const checkout = await createCheckout({
    orderRef: order.id,
    amountCents: order.amountCents,
    returnUrl: input.returnUrl,
    title: "Plan payment",
  });
  if (!checkout.pay_url)
    return { ok: false, error: "Could not start that order." };
  await setCheckout(order.id, checkout.transaction_id, checkout.pay_url);
  return { ok: true, url: checkout.pay_url };
}

async function grantOrder(order: PlanOrder): Promise<string> {
  const plan = (await loadPlanCatalog()).find((p) => p.slug === order.planSlug);
  if (!plan) throw new Error(`plan ${order.planSlug} no longer exists`);
  const now = new Date();
  if (plan.kind === "event_pass") {
    if (!plan.eventPass) throw new Error("event pass terms missing");
    return mintEventPass({
      vendorId: order.vendorId,
      startsAt: now,
      endsAt: new Date(now.getTime() + plan.eventPass.durationDays * DAY_MS),
      prepaidCents: order.amountCents,
      createdBy: order.vendorId,
    });
  }
  return grantSubscription({
    vendorId: order.vendorId,
    plan,
    interval: "month",
    priceCents: order.amountCents,
    periodStart: now,
    renewalAnchor: now,
    founder: false,
  });
}

/** Grant an order this run has claimed. Only a failed grant gives the claim
 *  back: once the plan is granted, a retry would grant it twice. */
async function grantClaimed(order: PlanOrder): Promise<void> {
  let grantRef: string;
  try {
    grantRef = await grantOrder(order);
  } catch (err) {
    await releaseGrant(order.id).catch(() => undefined);
    throw err;
  }
  await markGranted(order.id, grantRef);
  const email = await vendorEmail(order.vendorId).catch(() => null);
  if (email) await syncVendorEntitlements({ id: order.vendorId, email });
}

export type ReconcileOutcome =
  "granted" | "confirmed" | "claimed" | "expired" | "waiting" | "unchanged";

/** Bring one order in line with paykit and grant it once confirmed. Safe to
 *  run concurrently and repeatedly: every state change is a conditional
 *  update, and only the run that wins `claimGrant` grants. */
export async function reconcileOrder(
  id: string,
  now: Date = new Date(),
): Promise<ReconcileOutcome> {
  const order = await getOrder(id);
  if (!order) return "unchanged";
  if (["granted", "cancelled", "expired"].includes(order.status)) {
    return "unchanged";
  }

  const remote = await lookupCheckout(order.id);
  if (remote?.status === "confirmed") {
    const confirmedAt = remote.confirmed_at ?? now.toISOString();
    if (!(await claimGrant(order.id, confirmedAt))) return "unchanged";
    await grantClaimed(order);
    return "granted";
  }

  if (remote?.status === "claimed") {
    const moved = await transition(order.id, ["pending"], {
      status: "paid_claimed",
    });
    return moved ? "claimed" : "unchanged";
  }

  const age = now.getTime() - new Date(order.createdAt).getTime();
  if (age > ORDER_TTL_DAYS * DAY_MS && order.status !== "confirmed") {
    const expired = await transition(order.id, ["pending", "paid_claimed"], {
      status: "expired",
    });
    return expired ? "expired" : "unchanged";
  }
  return "waiting";
}

/** Cancel an order nobody has paid; false once it is confirmed or closed. */
export function cancelOrder(id: string): Promise<boolean> {
  return transition(id, ["pending", "paid_claimed"], { status: "cancelled" });
}

export interface SweepResult {
  checked: number;
  granted: number;
  expired: number;
  failed: number;
}

/** Reconcile every open order (or one vendor's); one failure never stops the
 *  rest. */
export async function reconcileOpenOrders(
  vendorId?: string,
): Promise<SweepResult> {
  const open = await listOpenOrders(vendorId);
  const result: SweepResult = {
    checked: open.length,
    granted: 0,
    expired: 0,
    failed: 0,
  };
  for (const order of open) {
    try {
      const outcome = await reconcileOrder(order.id);
      if (outcome === "granted") result.granted += 1;
      if (outcome === "expired") result.expired += 1;
    } catch (err) {
      result.failed += 1;
      console.error("plan order reconcile failed", order.id, err);
    }
  }
  return result;
}
