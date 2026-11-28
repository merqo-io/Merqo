import { loadPlanCatalog, type Plan } from "@/lib/pricing/catalog";
import {
  grantSubscription,
  loadVendorSubscriptions,
  mintEventPass,
} from "@/lib/entitlements/store";
import { syncVendorEntitlements } from "@/lib/entitlements/push";
import {
  createCheckout,
  lookupCheckout,
  type PaykitLookup,
} from "@/lib/paykit/client";
import {
  claimGrant,
  findMintedEventPass,
  findPendingOrder,
  getOrder,
  insertOrder,
  listOpenOrders,
  markGranted,
  reclaimStaleGrant,
  releaseGrant,
  setCheckout,
  setProblem,
  transition,
  vendorEmail,
  type GrantActor,
  type PlanOrder,
} from "./store";

const DAY_MS = 86_400_000;
export const ORDER_TTL_DAYS = 7;
/** A claim with no recorded grant this old is taken to be a dead run. */
export const STALE_CLAIM_MS = 10 * 60_000;
const QKIT = "qkit";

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

function planKits(plan: { kind: string; includedKits: string[] }): string[] {
  return plan.kind === "starter"
    ? [...new Set([QKIT, ...plan.includedKits])]
    : plan.includedKits;
}

/** True when the vendor already holds an active subscription that covers a
 *  kit this plan covers; there is no upgrade or proration path yet. */
async function overlapsActiveSubscription(
  vendorId: string,
  plan: Plan,
  catalog: Plan[],
): Promise<boolean> {
  const wanted = new Set(planKits(plan));
  const subs = await loadVendorSubscriptions(vendorId);
  return subs
    .filter((sub) => sub.status === "active")
    .some((sub) => {
      const owned = catalog.find((p) => p.slug === sub.planSlug);
      const kits = owned ? planKits(owned) : sub.includedKits;
      return kits.some((kit) => wanted.has(kit));
    });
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
  const catalog = await loadPlanCatalog();
  const plan = catalog.find((p) => p.slug === input.planSlug);
  const amount = plan ? orderAmountCents(plan) : null;
  if (!plan || amount === null) {
    return { ok: false, error: "That plan is not available to order." };
  }
  if (
    plan.kind !== "event_pass" &&
    (await overlapsActiveSubscription(input.vendorId, plan, catalog))
  ) {
    return {
      ok: false,
      error:
        "You already have an active plan for that kit. Contact us to change it.",
    };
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
    // A retry must not mint a second pass for the same payment.
    const minted = await findMintedEventPass(order);
    if (minted) return minted;
    return mintEventPass({
      vendorId: order.vendorId,
      startsAt: now,
      endsAt: new Date(now.getTime() + plan.eventPass.durationDays * DAY_MS),
      prepaidCents: order.amountCents,
      createdBy: order.vendorId,
    });
  }
  // Subscriptions upsert on vendor and plan, so a retry rewrites the same row.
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
 *  back: once the plan is granted, a retry would grant it twice. A run that
 *  dies after granting leaves the claim for `reclaimStaleGrant`. */
async function grantClaimed(order: PlanOrder): Promise<void> {
  let grantRef: string;
  try {
    grantRef = await grantOrder(order);
  } catch (err) {
    await releaseGrant(order.id).catch((releaseErr: unknown) => {
      console.error("plan order release failed", order.id, releaseErr);
    });
    throw err;
  }
  try {
    await markGranted(order.id, grantRef);
  } catch (err) {
    console.error("plan order granted, not recorded", order.id, grantRef, err);
    throw err;
  }
  const email = await vendorEmail(order.vendorId).catch(() => null);
  if (email) await syncVendorEntitlements({ id: order.vendorId, email });
}

export type ReconcileOutcome =
  "granted" | "claimed" | "expired" | "waiting" | "mismatch" | "unchanged";

export interface ReconcileOptions {
  actor: GrantActor;
  now?: Date;
  /** Retry a stuck claim now instead of waiting for it to go stale. */
  retryNow?: boolean;
}

function mismatch(order: PlanOrder, remote: PaykitLookup): string | null {
  if (remote.order_ref !== order.id) {
    return `paykit answered for order ${remote.order_ref}`;
  }
  if (remote.amount_cents !== order.amountCents) {
    return `paykit amount ${remote.amount_cents} differs from order ${order.amountCents}`;
  }
  return null;
}

/** Store or clear paykit's disagreement; true when it disagrees. */
async function recordMismatch(
  order: PlanOrder,
  remote: PaykitLookup,
): Promise<boolean> {
  const conflict = mismatch(order, remote);
  if (conflict) {
    console.error("plan order mismatch", order.id, conflict);
    await setProblem(order.id, conflict);
    return true;
  }
  if (order.problem) await setProblem(order.id, null);
  return false;
}

async function grantConfirmed(
  order: PlanOrder,
  remote: PaykitLookup,
  opts: ReconcileOptions,
  now: Date,
): Promise<ReconcileOutcome> {
  const confirmedAt =
    remote.confirmed_at ?? order.confirmedAt ?? now.toISOString();
  const grantable = { ...order, confirmedAt: order.confirmedAt ?? confirmedAt };
  if (await claimGrant(order.id, confirmedAt, opts.actor)) {
    await grantClaimed(grantable);
    return "granted";
  }
  const staleBefore = new Date(
    now.getTime() - (opts.retryNow ? 0 : STALE_CLAIM_MS),
  ).toISOString();
  if (await reclaimStaleGrant(order.id, staleBefore, opts.actor)) {
    await grantClaimed(grantable);
    return "granted";
  }
  return "unchanged";
}

/** Bring one order in line with paykit and grant it once confirmed. Safe to
 *  run concurrently and repeatedly: every state change is a conditional
 *  update, and only the run that wins the claim grants. Expired orders are
 *  still looked up, because a late payment is still a payment. */
export async function reconcileOrder(
  id: string,
  opts: ReconcileOptions,
): Promise<ReconcileOutcome> {
  const now = opts.now ?? new Date();
  const order = await getOrder(id);
  if (!order || ["granted", "cancelled"].includes(order.status)) {
    return "unchanged";
  }

  const remote = await lookupCheckout(order.id);
  if (remote && (await recordMismatch(order, remote))) return "mismatch";

  if (remote?.status === "confirmed") {
    return grantConfirmed(order, remote, opts, now);
  }
  if (order.status === "expired") return "unchanged";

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

/** Cancel an order nobody has paid. paykit is asked first: an order it shows
 *  as paid or claimed is never cancelled here. False when it cannot be. */
export async function cancelOrder(id: string): Promise<boolean> {
  const remote = await lookupCheckout(id);
  if (remote && remote.status !== "pending") return false;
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
  actor: GrantActor,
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
      const outcome = await reconcileOrder(order.id, { actor });
      if (outcome === "granted") result.granted += 1;
      if (outcome === "expired") result.expired += 1;
    } catch (err) {
      result.failed += 1;
      console.error("plan order reconcile failed", order.id, err);
    }
  }
  return result;
}
