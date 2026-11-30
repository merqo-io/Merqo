import { randomUUID } from "node:crypto";
import { loadPlanCatalog, type Plan } from "@/lib/pricing/catalog";
import {
  grantSubscription,
  loadVendorSubscriptions,
  mintEventPass,
} from "@/lib/entitlements/store";
import { syncVendorEntitlements } from "@/lib/entitlements/push";
import {
  confirmCheckout,
  createCheckout,
  lookupCheckout,
  type PaykitLookup,
} from "@/lib/paykit/client";
import {
  claimGrant,
  eventPassExists,
  findPendingOrder,
  getOrder,
  insertOrder,
  listOpenOrders,
  markGranted,
  reclaimStaleGrant,
  releaseGrant,
  reserveGrantRef,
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

/** True when a claim was taken long enough ago to be a dead run, so another
 *  run (or an admin retry) may take it over. */
export function isStuckGrant(order: PlanOrder, now = new Date()): boolean {
  return (
    order.status === "confirmed" &&
    order.grantedAt !== null &&
    now.getTime() - new Date(order.grantedAt).getTime() >= STALE_CLAIM_MS
  );
}

/** What the plan costs for one order, straight from the catalog; null when
 *  the plan cannot be bought this way. */
export function orderAmountCents(plan: Plan): number | null {
  if (!plan.active) return null;
  let cents = 0;
  if (plan.kind === "event_pass") cents = plan.eventPass?.priceCents ?? 0;
  else if (["kit", "bundle"].includes(plan.kind)) {
    cents = plan.monthlyCents;
  }
  return cents > 0 ? cents : null;
}

function planKits(plan: { includedKits: string[] }): string[] {
  return plan.includedKits;
}

/** True when the vendor already holds an active subscription that covers a
 *  kit this plan covers; there is no upgrade or proration path yet. */
async function overlapsActiveSubscription(
  vendorId: string,
  plan: Plan,
  catalog: Plan[],
  ignoreSlug?: string,
): Promise<boolean> {
  const wanted = new Set(planKits(plan));
  const subs = await loadVendorSubscriptions(vendorId);
  return subs
    .filter((sub) => sub.status === "active" && sub.planSlug !== ignoreSlug)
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

/** Mint the order's event pass under an id fixed before minting, so a retry
 *  finds the pass by id and only mints when the row is missing. */
async function grantEventPass(
  order: PlanOrder,
  terms: NonNullable<Plan["eventPass"]>,
): Promise<string> {
  const passId = await reserveGrantRef(order.id, randomUUID());
  if (await eventPassExists(passId)) return passId;
  const now = new Date();
  return mintEventPass({
    id: passId,
    vendorId: order.vendorId,
    startsAt: now,
    endsAt: new Date(now.getTime() + terms.durationDays * DAY_MS),
    prepaidCents: order.amountCents,
    createdBy: order.vendorId,
  });
}

/** The grant reference, or null when the vendor now holds a plan for the kit
 *  and nothing was granted. */
async function grantOrder(order: PlanOrder): Promise<string | null> {
  const catalog = await loadPlanCatalog();
  const plan = catalog.find((p) => p.slug === order.planSlug);
  if (!plan) throw new Error(`plan ${order.planSlug} no longer exists`);
  if (plan.kind === "event_pass") {
    if (!plan.eventPass) throw new Error("event pass terms missing");
    return grantEventPass(order, plan.eventPass);
  }
  // The plan's own active row is what a retry upserts, not an overlap.
  if (
    await overlapsActiveSubscription(
      order.vendorId,
      plan,
      catalog,
      order.planSlug,
    )
  ) {
    return null;
  }
  const now = new Date();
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

async function release(order: PlanOrder, claimedAt: string): Promise<void> {
  await releaseGrant(order.id, claimedAt).catch((err: unknown) => {
    console.error("plan order release failed", order.id, err);
  });
}

/** Grant an order this run has claimed at `claimedAt`. A failed or refused
 *  grant gives the claim back; once the plan is granted a retry would grant
 *  it twice, so a run that dies after granting leaves the claim for
 *  `reclaimStaleGrant`. False when nothing was granted. */
async function grantClaimed(
  order: PlanOrder,
  claimedAt: string,
): Promise<boolean> {
  let grantRef: string | null;
  try {
    grantRef = await grantOrder(order);
  } catch (err) {
    await release(order, claimedAt);
    throw err;
  }
  if (grantRef === null) {
    const reason = "vendor already has an active plan for this kit";
    console.error("plan order refused", order.id, reason);
    await setProblem(order.id, reason);
    await release(order, claimedAt);
    return false;
  }
  try {
    await markGranted(order.id, grantRef);
  } catch (err) {
    console.error("plan order granted, not recorded", order.id, grantRef, err);
    throw err;
  }
  const email = await vendorEmail(order.vendorId).catch(() => null);
  if (email) await syncVendorEntitlements({ id: order.vendorId, email });
  return true;
}

export type ReconcileOutcome =
  "granted" | "claimed" | "expired" | "waiting" | "mismatch" | "unchanged";

export interface ReconcileOptions {
  actor: GrantActor;
  now?: Date;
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
  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS).toISOString();
  const claimedAt =
    (await claimGrant(order.id, confirmedAt, opts.actor)) ??
    (await reclaimStaleGrant(order.id, staleBefore, opts.actor));
  if (!claimedAt) return "unchanged";
  return (await grantClaimed(grantable, claimedAt)) ? "granted" : "mismatch";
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

export type ConfirmRefusal =
  "not_confirmable" | "already_confirmed" | "paykit_not_found";

/** Admin asserts the money arrived: confirm the payment in paykit, then grant
 *  through the normal reconcile path. Only a vendor-claimed order qualifies, so
 *  an expired or cancelled order is never confirmed. paykit's amount and
 *  reference are checked first, so a disagreeing order is never confirmed.
 *  `onConfirmed` runs as soon as paykit has confirmed, so the caller can audit
 *  it even if the grant that follows fails. */
export async function confirmAndGrantOrder(
  id: string,
  opts: ReconcileOptions & { onConfirmed?: () => Promise<void> },
): Promise<ReconcileOutcome | ConfirmRefusal> {
  const order = await getOrder(id);
  if (!order) return "not_confirmable";
  if (order.status === "confirmed") return "already_confirmed";
  if (order.status !== "paid_claimed" || !order.paykitTransactionId) {
    return "not_confirmable";
  }
  const remote = await lookupCheckout(order.id);
  if (remote && (await recordMismatch(order, remote))) return "mismatch";
  const confirmed = await confirmCheckout(order.paykitTransactionId);
  if (!confirmed) return "paykit_not_found";
  await opts.onConfirmed?.();
  return reconcileOrder(id, opts);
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
