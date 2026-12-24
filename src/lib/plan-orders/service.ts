import { randomUUID } from "node:crypto";
import { loadPlanCatalog, type Plan } from "@/lib/pricing/catalog";
import { annualCents } from "@/lib/pricing/calc";
import { loadFounderPricing } from "@/lib/entitlements/founder-pricing";
import { subscriptionPhase } from "@/lib/entitlements/lifecycle";
import {
  FounderCapError,
  FounderClosedError,
  grantSubscription,
  loadVendorSubscriptions,
  mintEventPass,
  type SubscriptionRow,
} from "@/lib/entitlements/store";
import { syncVendorEntitlements } from "@/lib/entitlements/push";
import { notifyFounder } from "@/lib/founder-alert";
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
  flagCancelledOrder,
  getOrder,
  insertOrder,
  listCancelledCheckouts,
  listOpenOrders,
  markGranted,
  periodStartSupported,
  readPeriodStart,
  reclaimStaleGrant,
  releaseGrant,
  replacePeriodStart,
  reserveGrantRef,
  reservePeriodStart,
  setCheckout,
  setProblem,
  transition,
  unfinishedGrant,
  vendorEmail,
  type GrantActor,
  type PlanOrder,
} from "./store";
import { earlyRenewalCopy, renewalStart, renewalState } from "./renewal";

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

export type OrderInterval = "month" | "year";

/** What the plan costs for one order, straight from the catalog; null when
 *  the plan cannot be bought this way. Event passes are one-off, so interval
 *  and founder do not apply to them. A founder price needs the plan to carry
 *  one; without it the order is not offered at a founder price. */
export function orderAmountCents(
  plan: Plan,
  interval: OrderInterval = "month",
  founder = false,
): number | null {
  if (!plan.active) return null;
  let cents = 0;
  if (plan.kind === "event_pass") cents = plan.eventPass?.priceCents ?? 0;
  else if (["kit", "bundle"].includes(plan.kind)) {
    const monthly = founder ? plan.founderMonthlyCents : plan.monthlyCents;
    if (!monthly) return null;
    cents = interval === "year" ? annualCents(monthly) : monthly;
  }
  return cents > 0 ? cents : null;
}

function planKits(plan: { includedKits: string[] }): string[] {
  return plan.includedKits;
}

/** True when a different plan that has not run out covers a kit this plan
 *  covers; there is no upgrade or proration path here. */
function coveredByOtherPlan(
  subs: SubscriptionRow[],
  plan: Plan,
  catalog: Plan[],
  nowMs: number,
): boolean {
  const wanted = new Set(planKits(plan));
  return subs
    .filter((sub) => sub.planSlug !== plan.slug)
    .filter((sub) => subscriptionPhase(sub, nowMs).kind !== "expired")
    .some((sub) => {
      const owned = catalog.find((p) => p.slug === sub.planSlug);
      const kits = owned ? planKits(owned) : sub.includedKits;
      return kits.some((kit) => wanted.has(kit));
    });
}

const ACTIVE_PLAN =
  "You already have an active plan for that kit. Contact us to change it.";
const IN_PROGRESS =
  "You already have a payment in progress for that plan. Wait for it to finish first.";

/** Keep one open order per plan: cancel the unpaid orders at another interval,
 *  and return false when any order for the plan is paid or awaiting
 *  confirmation. */
async function clearSiblingOrders(
  vendorId: string,
  planSlug: string,
  interval: OrderInterval,
): Promise<boolean> {
  const open = (await listOpenOrders(vendorId)).filter(
    (o) =>
      o.planSlug === planSlug &&
      ["pending", "paid_claimed", "confirmed"].includes(o.status),
  );
  if (open.some((o) => o.status !== "pending")) return false;
  for (const sibling of open.filter((o) => o.interval !== interval)) {
    if (!(await cancelOrder(sibling.id))) return false;
  }
  return true;
}

/** Why a subscription order cannot start, or null when it can. */
async function startBlocker(
  vendorId: string,
  plan: Plan,
  catalog: Plan[],
  interval: OrderInterval,
): Promise<string | null> {
  if (plan.kind === "event_pass") return null;
  const nowMs = Date.now();
  const subs = await loadVendorSubscriptions(vendorId);
  if (coveredByOtherPlan(subs, plan, catalog, nowMs)) return ACTIVE_PLAN;
  const state = renewalState(subs, plan.slug, nowMs);
  if (state.kind !== "none") {
    // A renewal cannot be granted safely without the column, so it is refused
    // before the vendor pays.
    if (!(await periodStartSupported())) return ACTIVE_PLAN;
    if (state.kind === "contact") {
      return "Contact us to change or renew this plan.";
    }
    if (state.kind === "early") {
      return earlyRenewalCopy(state.endMs, state.opensMs);
    }
  }
  if (!(await clearSiblingOrders(vendorId, plan.slug, interval))) {
    return IN_PROGRESS;
  }
  return null;
}

/** The vendor's pending order at the quoted price, reusing one when it still
 *  matches, or the reason there is none. */
async function openOrder(
  quote: Parameters<typeof insertOrder>[0],
): Promise<PlanOrder | string> {
  const { vendorId, planSlug, interval } = quote;
  const pending = await findPendingOrder(vendorId, planSlug, interval);
  if (pending) {
    const current =
      pending.amountCents === quote.amountCents &&
      pending.founder === quote.founder;
    if (current) return pending;
    // The price can move between orders, so a stale one is never paid.
    if (!(await cancelOrder(pending.id))) return IN_PROGRESS;
  }
  const order = await insertOrder(quote);
  if (order) return order;
  // Another request inserted first, possibly at another interval or price.
  const winner = await findPendingOrder(vendorId, planSlug, interval);
  return winner &&
    winner.amountCents === quote.amountCents &&
    winner.founder === quote.founder
    ? winner
    : IN_PROGRESS;
}

export type StartResult =
  { ok: true; url: string } | { ok: false; error: string };

/** Create (or reuse) the vendor's pending order for a plan and return the
 *  hosted PayNow page. The order id is the paykit order reference, so a retry
 *  after a half-finished attempt replays the same checkout. */
export async function startPlanOrder(input: {
  vendorId: string;
  planSlug: string;
  interval?: OrderInterval;
  returnUrl: string;
}): Promise<StartResult> {
  const catalog = await loadPlanCatalog();
  const plan = catalog.find((p) => p.slug === input.planSlug);
  const isPass = plan?.kind === "event_pass";
  const interval: OrderInterval = isPass
    ? "month"
    : (input.interval ?? "month");
  const founder =
    plan && !isPass
      ? (await loadFounderPricing(input.vendorId, plan)) !== null
      : false;
  const amount = plan ? orderAmountCents(plan, interval, founder) : null;
  if (!plan || amount === null) {
    return { ok: false, error: "That plan is not available to order." };
  }
  const blocked = await startBlocker(input.vendorId, plan, catalog, interval);
  if (blocked) return { ok: false, error: blocked };
  const order = await openOrder({
    vendorId: input.vendorId,
    planSlug: plan.slug,
    amountCents: amount,
    interval,
    founder,
  });
  if (typeof order === "string") return { ok: false, error: order };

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

/** Stop before fixing a start, leaving a note for the admin that names what
 *  this order waits on. */
async function holdForEarlierGrant(
  order: PlanOrder,
  blocker: string | null,
): Promise<never> {
  const reason = blocker
    ? `waiting for order ${blocker} to be granted first`
    : "another order for this plan already holds this period start";
  await setProblem(order.id, reason);
  throw new Error(reason);
}

/** The start to grant when a run has already fixed one. */
async function reuseStart(
  order: PlanOrder,
  claimedAt: string,
  fixed: Date,
): Promise<Date> {
  const subs = await loadVendorSubscriptions(order.vendorId);
  // Subscription rows are never deleted, so with none for the plan no grant
  // has written this period and a later start costs the vendor nothing.
  if (!subs.some((sub) => sub.planSlug === order.planSlug)) {
    const start = new Date();
    await replacePeriodStart(order.id, claimedAt, start.toISOString());
    return start;
  }
  // The earlier run may have written it, so it cannot move.
  if (Date.now() - fixed.getTime() > DAY_MS) {
    await setProblem(
      order.id,
      "the paid period starts more than a day before this grant, check the plan end date",
    );
  }
  return fixed;
}

/** The start of the period this order pays for, fixed on the order before the
 *  grant so a retry reuses it. */
async function fixPeriodStart(
  order: PlanOrder,
  claimedAt: string,
): Promise<Date> {
  const fixed = await readPeriodStart(order.id);
  if (fixed === undefined) return new Date();
  if (fixed) return reuseStart(order, claimedAt, new Date(fixed));
  const { vendorId, planSlug, id } = order;
  const blocker = await unfinishedGrant(vendorId, planSlug, id);
  if (blocker) return holdForEarlierGrant(order, blocker);
  // Read after the guard: an earlier grant may have just moved the period end.
  const subs = await loadVendorSubscriptions(vendorId);
  const start = renewalStart(subs, planSlug, new Date());
  const reserved = await reservePeriodStart(id, start.toISOString());
  if (reserved === null) {
    return holdForEarlierGrant(
      order,
      await unfinishedGrant(vendorId, planSlug, id),
    );
  }
  return new Date(reserved);
}

/** The grant reference, or null when the vendor now holds a plan for the kit
 *  and nothing was granted. */
async function grantOrder(
  order: PlanOrder,
  claimedAt: string,
): Promise<string | null> {
  const catalog = await loadPlanCatalog();
  const plan = catalog.find((p) => p.slug === order.planSlug);
  if (!plan) throw new Error(`plan ${order.planSlug} no longer exists`);
  if (plan.kind === "event_pass") {
    if (!plan.eventPass) throw new Error("event pass terms missing");
    return grantEventPass(order, plan.eventPass);
  }
  const subs = await loadVendorSubscriptions(order.vendorId);
  if (coveredByOtherPlan(subs, plan, catalog, Date.now())) return null;
  const start = await fixPeriodStart(order, claimedAt);
  const base = {
    vendorId: order.vendorId,
    plan,
    interval: order.interval,
    priceCents: order.amountCents,
    periodStart: start,
    renewalAnchor: start,
  };
  try {
    return await grantSubscription({ ...base, founder: order.founder });
  } catch (err) {
    if (
      !order.founder ||
      !(err instanceof FounderCapError || err instanceof FounderClosedError)
    ) {
      throw err;
    }
    // The offer filled or closed between order and confirm. The vendor paid
    // the founder amount for this period, so they get the period without the
    // locked-for-life flag rather than a failed or repriced grant; admin sees
    // the note and decides what to do about the renewal price.
    await setProblem(
      order.id,
      "founder price was charged but the founder offer ended before the grant, so the plan was granted as non-founder at the amount paid; renew at the catalog price",
    );
    return grantSubscription({ ...base, founder: false });
  }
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
    grantRef = await grantOrder(order, claimedAt);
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
    return `PayKit answered for order ${remote.order_ref}`;
  }
  if (remote.amount_cents !== order.amountCents) {
    return `PayKit amount ${remote.amount_cents} differs from order ${order.amountCents}`;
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

export const PAID_AFTER_CANCEL =
  "paid after it was cancelled, refund or grant by hand";

/** A cancelled order's PayNow page stays payable, so a payment on one is
 *  flagged for an admin. It is never granted and its status never changes.
 *  Returns how many checks failed. */
async function flagPaidCancelledOrders(vendorId?: string): Promise<number> {
  let failed = 0;
  try {
    for (const order of await listCancelledCheckouts(vendorId)) {
      if (order.problem === PAID_AFTER_CANCEL) continue;
      try {
        const remote = await lookupCheckout(order.id);
        if (remote?.status !== "claimed" && remote?.status !== "confirmed") {
          continue;
        }
        if (await flagCancelledOrder(order.id, PAID_AFTER_CANCEL)) {
          await notifyFounder(`Plan order ${order.id}: ${PAID_AFTER_CANCEL}`);
        }
      } catch (err) {
        failed += 1;
        console.error("cancelled order check failed", order.id, err);
      }
    }
  } catch (err) {
    failed += 1;
    console.error("cancelled orders read failed", err);
  }
  return failed;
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
  result.failed += await flagPaidCancelledOrders(vendorId);
  return result;
}
