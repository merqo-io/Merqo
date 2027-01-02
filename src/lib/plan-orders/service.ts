import { loadPlanCatalog, type Plan } from "@/lib/pricing/catalog";
import { annualCents } from "@/lib/pricing/calc";
import { loadFounderPricing } from "@/lib/entitlements/founder-pricing";
import { loadVendorSubscriptions } from "@/lib/entitlements/store";
import {
  confirmCheckout,
  createCheckout,
  lookupCheckout,
  type PaykitLookup,
} from "@/lib/paykit/client";
import {
  claimGrant,
  countOrdersSince,
  findPendingOrder,
  getOrder,
  insertOrder,
  listCancelledCheckouts,
  listOpenOrders,
  listVendorCancelledCheckouts,
  periodStartSupported,
  reclaimStaleGrant,
  setCheckout,
  setProblem,
  transition,
  type GrantActor,
  type PlanOrder,
} from "./store";
import {
  coveredByOtherPlan,
  grantClaimed,
  markStuck,
  release,
  STALE_CLAIM_MS,
} from "./grant";
import {
  CLOSED_AS_REFUNDED,
  isClosing,
  NOT_GRANTED,
  PAYKIT_MISMATCH,
  PAYMENT_REJECTED,
} from "./problems";
import { returnToPending } from "./pending-store";
import { flagIfPaid, flagIfRejected, withdrawClaim } from "./late-payment";
import { earlyRenewalCopy, renewalState } from "./renewal";
import { planOrdersOrigin } from "./site-origin";
import { emailVendor } from "./vendor-email";
import { notifyFounder, planOrderClaimedAlertText } from "@/lib/founder-alert";

export { STALE_CLAIM_MS } from "./grant";

const DAY_MS = 86_400_000;
export const ORDER_TTL_DAYS = 7;
/** Orders one vendor may create in a day, which also bounds how many
 *  cancelled payment pages the checks have to cover. */
export const DAILY_ORDER_LIMIT = 10;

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

const ACTIVE_PLAN =
  "You already have an active plan for that kit. Contact us to change it.";
const IN_PROGRESS =
  "You already have a payment in progress for that plan. Wait for it to finish first.";
const TOO_MANY_ORDERS =
  "You have started too many orders today. Try again tomorrow, or contact us.";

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

/** True when the vendor is at the daily limit and has no pending order at this
 *  quote to reuse. */
async function overDailyLimit(
  quote: Parameters<typeof insertOrder>[0],
): Promise<boolean> {
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const created = await countOrdersSince(quote.vendorId, since);
  if (created < DAILY_ORDER_LIMIT) return false;
  const pending = await findPendingOrder(
    quote.vendorId,
    quote.planSlug,
    quote.interval,
  );
  return (
    pending?.amountCents !== quote.amountCents ||
    pending.founder !== quote.founder
  );
}

/** The vendor's pending order at the quoted price, reusing one when it still
 *  matches, or the reason there is none. */
async function openOrder(
  quote: Parameters<typeof insertOrder>[0],
): Promise<PlanOrder | string> {
  const { vendorId, planSlug, interval } = quote;
  const pending = await findPendingOrder(vendorId, planSlug, interval);
  if (pending) {
    // Never paid again: a payment on it could not be granted.
    if (isClosing(pending.problem)) return IN_PROGRESS;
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
  const quote = {
    vendorId: input.vendorId,
    planSlug: plan.slug,
    amountCents: amount,
    interval,
    founder,
  };
  // Checked before the blocker, which cancels orders and calls paykit.
  if (await overDailyLimit(quote)) {
    return { ok: false, error: TOO_MANY_ORDERS };
  }
  const blocked = await startBlocker(input.vendorId, plan, catalog, interval);
  if (blocked) return { ok: false, error: blocked };
  const order = await openOrder(quote);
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

/** Store or clear paykit's disagreement; true when it disagrees. Why a paid
 *  order is stuck stays on it across runs, or every run would alert again. */
async function recordMismatch(
  order: PlanOrder,
  remote: PaykitLookup,
): Promise<boolean> {
  const conflict = mismatch(order, remote);
  if (conflict) {
    console.error("plan order mismatch", order.id, conflict);
    const paid =
      ["claimed", "confirmed"].includes(remote.status) ||
      ["paid_claimed", "confirmed"].includes(order.status);
    if (paid) await markStuck(order, conflict);
    else await setProblem(order.id, conflict);
    return true;
  }
  const { problem } = order;
  if (
    problem &&
    (!problem.startsWith(NOT_GRANTED) || problem.startsWith(PAYKIT_MISMATCH))
  ) {
    await setProblem(order.id, null);
  }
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
  // An admin may have started a refund since the order was read.
  const current = await getOrder(order.id).catch(async (err: unknown) => {
    await release(order, claimedAt);
    throw err;
  });
  if (current && isClosing(current.problem)) {
    await release(order, claimedAt);
    return "unchanged";
  }
  return (await grantClaimed(grantable, claimedAt)) ? "granted" : "mismatch";
}

/** True when no payment can move the order: finished, or refunded by hand. */
function isSettled(order: PlanOrder): boolean {
  return (
    ["granted", "cancelled"].includes(order.status) || isClosing(order.problem)
  );
}

/** Only the run that wins the move alerts the founder. An expired order counts:
 *  a late payer has to be seen. */
async function markClaimed(order: PlanOrder): Promise<ReconcileOutcome> {
  const moved = await transition(order.id, ["pending", "expired"], {
    status: "paid_claimed",
  });
  if (!moved) return "unchanged";
  await notifyFounder(planOrderClaimedAlertText(order, planOrdersOrigin()));
  return "claimed";
}

/** Move an order PayKit has not confirmed: claimed, claim withdrawn, or past
 *  its deadline. PayKit answers pending once a claim is declined or undone, and
 *  the vendor may claim again right after, hence the second lookup. */
async function followUnconfirmed(
  order: PlanOrder,
  remote: PaykitLookup | null,
  now: Date,
): Promise<ReconcileOutcome> {
  if (remote?.status === "claimed") return markClaimed(order);
  if (order.status === "expired") return "unchanged";

  const age = now.getTime() - new Date(order.createdAt).getTime();
  const overdue = age > ORDER_TTL_DAYS * DAY_MS;
  if (
    remote?.status === "pending" &&
    order.status === "paid_claimed" &&
    !overdue
  ) {
    const moved = await returnToPending(order.id);
    if (moved === "blocked") {
      await transition(order.id, ["paid_claimed"], { status: "cancelled" });
    }
    if (moved !== "moved") return "unchanged";
    const again = await lookupCheckout(order.id).catch((err: unknown) => {
      console.error("claim recheck failed", order.id, err);
      return null;
    });
    return again?.status === "claimed" ? markClaimed(order) : "waiting";
  }
  if (overdue && order.status !== "confirmed") {
    const expired = await transition(order.id, ["pending", "paid_claimed"], {
      status: "expired",
    });
    return expired ? "expired" : "unchanged";
  }
  return "waiting";
}

/** Bring one order in line with paykit and grant it once confirmed. Safe to
 *  run concurrently and repeatedly: every state change is a conditional
 *  update, and only the run that wins the claim grants. Expired orders are
 *  still looked up, because a late payment is still a payment. An order being
 *  closed as refunded is left alone. */
export async function reconcileOrder(
  id: string,
  opts: ReconcileOptions,
): Promise<ReconcileOutcome> {
  const now = opts.now ?? new Date();
  const order = await getOrder(id);
  if (!order || isSettled(order)) return "unchanged";

  const remote = await lookupCheckout(order.id);
  if (remote && (await recordMismatch(order, remote))) return "mismatch";

  if (remote?.status === "confirmed") {
    return grantConfirmed(order, remote, opts, now);
  }
  return followUnconfirmed(order, remote, now);
}

export type ConfirmRefusal =
  | "not_confirmable"
  | "already_confirmed"
  | "paykit_not_found"
  | "closing"
  | "cancelled";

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
  if (isClosing(order.problem)) return "closing";
  if (order.status === "confirmed") return "already_confirmed";
  if (order.status !== "paid_claimed" || !order.paykitTransactionId) {
    return "not_confirmable";
  }
  const remote = await lookupCheckout(order.id);
  if (remote && (await recordMismatch(order, remote))) return "mismatch";
  const confirmed = await confirmCheckout(order.paykitTransactionId);
  if (!confirmed) return "paykit_not_found";
  await opts.onConfirmed?.();
  const outcome = await reconcileOrder(id, opts);
  if (outcome !== "unchanged") return outcome;
  return (await flagIfRejected(id)) ? "cancelled" : outcome;
}

/** Cancel an order nobody has paid. paykit is asked first: an order it shows
 *  as paid or claimed is never cancelled here, nor is one being closed as
 *  refunded. False when it cannot be. */
export async function cancelOrder(id: string): Promise<boolean> {
  const order = await getOrder(id);
  if (order && isClosing(order.problem)) return false;
  const remote = await lookupCheckout(id);
  if (remote && remote.status !== "pending") return false;
  return transition(id, ["pending", "paid_claimed"], { status: "cancelled" });
}

export type RejectOutcome =
  "rejected" | "not_rejectable" | "confirmed" | "paid_after_cancel";

/** Admin rejects a claimed payment that never arrived. PayKit goes first, so its failure leaves the order as it was,
 *  and is asked again after the cancel because it can still confirm; the sweep covers a failure of that check.
 *  A callback may move the order to pending or expired in between, hence the three statuses. */
export async function rejectOrder(id: string): Promise<RejectOutcome> {
  const order = await getOrder(id);
  if (order?.status !== "paid_claimed" || isClosing(order.problem)) {
    return "not_rejectable";
  }
  let remote = await lookupCheckout(id);
  if (remote?.status === "claimed") {
    remote = await withdrawClaim(id, remote.transaction_id);
  }
  if (remote?.status === "confirmed") return "confirmed";
  const rejected = await transition(
    id,
    ["paid_claimed", "pending", "expired"],
    {
      status: "cancelled",
      problem: PAYMENT_REJECTED,
    },
  );
  if (!rejected) return "not_rejectable";
  const paid = await flagIfPaid(order).catch((err: unknown) => {
    console.error("rejected order not checked", id, err);
    return false;
  });
  if (paid) return "paid_after_cancel";
  await emailVendor(order, "payment_not_found");
  return "rejected";
}

export interface SweepResult {
  checked: number;
  granted: number;
  expired: number;
  failed: number;
}

/** PayKit's payment notice is only a hint, so the status is looked up. An order
 *  cancelled before or during the reconcile gets the paid-after-cancel check
 *  unless refunded. */
export async function reconcileFromCallback(
  id: string,
): Promise<"handled" | "not_found"> {
  let order = await getOrder(id);
  if (!order) return "not_found";
  if (order.status !== "cancelled") {
    const outcome = await reconcileOrder(id, { actor: { by: "callback" } });
    if (outcome !== "unchanged") return "handled";
    order = await getOrder(id);
  }
  if (
    order?.status === "cancelled" &&
    order.problem !== CLOSED_AS_REFUNDED &&
    !isClosing(order.problem)
  ) {
    await flagIfPaid(order);
  }
  return "handled";
}

/** The cancelled orders to check: all of them in pages for the sweep, only the
 *  newest few for one vendor's return visit. */
async function* cancelledBatches(vendorId?: string) {
  if (vendorId) {
    yield await listVendorCancelledCheckouts(vendorId);
    return;
  }
  let after: string | undefined;
  for (;;) {
    const page = await listCancelledCheckouts(after);
    if (page.length === 0) return;
    yield page;
    after = page[page.length - 1].id;
  }
}

/** Returns how many checks failed. */
async function flagPaidCancelledOrders(vendorId?: string): Promise<number> {
  let failed = 0;
  try {
    for await (const batch of cancelledBatches(vendorId)) {
      for (const order of batch) {
        try {
          await flagIfPaid(order);
        } catch (err) {
          failed += 1;
          console.error("cancelled order check failed", order.id, err);
        }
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
