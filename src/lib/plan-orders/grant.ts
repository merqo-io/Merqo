import { randomUUID } from "node:crypto";
import { loadPlanCatalog, type Plan } from "@/lib/pricing/catalog";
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
  eventPassExists,
  markGranted,
  readPeriodStart,
  releaseGrant,
  replacePeriodStart,
  reserveGrantRef,
  reservePeriodStart,
  setProblem,
  unfinishedGrant,
  vendorEmail,
  type PlanOrder,
} from "./store";
import {
  clearGrantedMarker,
  clearStuckProblem,
  markAlertUnsent,
  raiseStuckProblem,
} from "./stuck-store";
import { NOT_GRANTED } from "./problems";
import { renewalStart } from "./renewal";
import { emailVendor } from "./vendor-email";

const DAY_MS = 86_400_000;
/** A claim with no recorded grant this old is taken to be a dead run. */
export const STALE_CLAIM_MS = 10 * 60_000;

function planKits(plan: { includedKits: string[] }): string[] {
  return plan.includedKits;
}

/** True when a different plan that has not run out covers a kit this plan
 *  covers; there is no upgrade or proration path here. */
export function coveredByOtherPlan(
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

/** A grant held back before fixing a start; the message names what the order
 *  waits on. */
class GrantHeld extends Error {}

function holdForEarlierGrant(blocker: string | null): never {
  throw new GrantHeld(
    blocker
      ? `waiting for order ${blocker} to be granted first`
      : "another order for this plan already holds this period start",
  );
}

/** A period start, with anything the admin should be told once it is granted. */
interface PeriodStart {
  start: Date;
  note: string | null;
}

/** The start to grant when a run has already fixed one. */
async function reuseStart(
  order: PlanOrder,
  claimedAt: string,
  fixed: Date,
): Promise<PeriodStart> {
  const subs = await loadVendorSubscriptions(order.vendorId);
  // Subscription rows are never deleted, so with none for the plan no grant
  // has written this period and a later start costs the vendor nothing.
  if (!subs.some((sub) => sub.planSlug === order.planSlug)) {
    const start = new Date();
    await replacePeriodStart(order.id, claimedAt, start.toISOString());
    return { start, note: null };
  }
  // The earlier run may have written it, so it cannot move.
  const late = Date.now() - fixed.getTime() > DAY_MS;
  return {
    start: fixed,
    note: late
      ? "the paid period starts more than a day before this grant, check the plan end date"
      : null,
  };
}

/** The start of the period this order pays for, fixed on the order before the
 *  grant so a retry reuses it. */
async function fixPeriodStart(
  order: PlanOrder,
  claimedAt: string,
): Promise<PeriodStart> {
  const fixed = await readPeriodStart(order.id);
  if (fixed === undefined) return { start: new Date(), note: null };
  if (fixed) return reuseStart(order, claimedAt, new Date(fixed));
  const { vendorId, planSlug, id } = order;
  const blocker = await unfinishedGrant(vendorId, planSlug, id);
  if (blocker) holdForEarlierGrant(blocker);
  // Read after the guard: an earlier grant may have just moved the period end.
  const subs = await loadVendorSubscriptions(vendorId);
  const start = renewalStart(subs, planSlug, new Date());
  const reserved = await reservePeriodStart(id, start.toISOString());
  if (reserved === null) {
    holdForEarlierGrant(await unfinishedGrant(vendorId, planSlug, id));
  }
  return { start: new Date(reserved), note: null };
}

interface Granted {
  ref: string;
  note: string | null;
}

/** What was granted, or null when the vendor now holds a plan for the kit and
 *  nothing was. */
async function grantOrder(
  order: PlanOrder,
  claimedAt: string,
): Promise<Granted | null> {
  const catalog = await loadPlanCatalog();
  const plan = catalog.find((p) => p.slug === order.planSlug);
  if (!plan) throw new Error(`plan ${order.planSlug} no longer exists`);
  if (plan.kind === "event_pass") {
    if (!plan.eventPass) throw new Error("event pass terms missing");
    return { ref: await grantEventPass(order, plan.eventPass), note: null };
  }
  const subs = await loadVendorSubscriptions(order.vendorId);
  if (coveredByOtherPlan(subs, plan, catalog, Date.now())) return null;
  const { start, note } = await fixPeriodStart(order, claimedAt);
  const base = {
    vendorId: order.vendorId,
    plan,
    interval: order.interval,
    priceCents: order.amountCents,
    periodStart: start,
    renewalAnchor: start,
  };
  try {
    const ref = await grantSubscription({ ...base, founder: order.founder });
    return { ref, note };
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
    return {
      ref: await grantSubscription({ ...base, founder: false }),
      note: "founder price was charged but the founder offer ended before the grant, so the plan was granted as non-founder at the amount paid; renew at the catalog price",
    };
  }
}

/** Alert the founder about the `problem` just written on an order. A failed
 *  send is marked on it, for a later run to try again. */
export async function alertFounder(
  id: string,
  problem: string,
  text: string,
): Promise<void> {
  if (await notifyFounder(text)) return;
  await markAlertUnsent(id, problem).catch((err: unknown) => {
    console.error("plan order alert not marked", id, err);
  });
}

/** Put why a paid order is not granted on the order and alert the founder when
 *  it first gets stuck. Never throws: neither may break the grant or the
 *  sweep. */
export async function markStuck(
  order: PlanOrder,
  reason: string,
): Promise<void> {
  const problem = `${NOT_GRANTED}${reason}`;
  try {
    if (await raiseStuckProblem(order.id, problem)) {
      await alertFounder(
        order.id,
        problem,
        `Plan order ${order.id} (${order.planSlug}) is paid but ${problem}`,
      );
    }
  } catch (err) {
    console.error("plan order stuck alert failed", order.id, err);
  }
}

export async function release(
  order: PlanOrder,
  claimedAt: string,
): Promise<void> {
  await releaseGrant(order.id, claimedAt).catch((err: unknown) => {
    console.error("plan order release failed", order.id, err);
  });
}

/** Leave on a granted order only what still applies to it. */
async function tidyProblem(id: string, note: string | null): Promise<void> {
  // First: neither write below replaces a closing marker.
  await clearGrantedMarker(id);
  await (note ? setProblem(id, note) : clearStuckProblem(id));
}

/** Grant an order this run has claimed at `claimedAt`. A failed or refused
 *  grant gives the claim back; once the plan is granted a retry would grant
 *  it twice, so a run that dies after granting leaves the claim for
 *  `reclaimStaleGrant`. False when no grant was recorded on the order. */
export async function grantClaimed(
  order: PlanOrder,
  claimedAt: string,
): Promise<boolean> {
  let granted: Granted | null;
  try {
    granted = await grantOrder(order, claimedAt);
  } catch (err) {
    // Other errors can carry vendor data, so their text stays in the log.
    await markStuck(
      order,
      err instanceof GrantHeld
        ? err.message
        : "the grant failed, check the server logs",
    );
    await release(order, claimedAt);
    throw err;
  }
  if (granted === null) {
    const reason = "vendor already has an active plan for this kit";
    console.error("plan order refused", order.id, reason);
    await markStuck(order, reason);
    await release(order, claimedAt);
    return false;
  }
  const { ref, note } = granted;
  let recorded: boolean;
  try {
    recorded = await markGranted(order.id, ref);
  } catch (err) {
    console.error("plan order granted, not recorded", order.id, ref, err);
    await markStuck(
      order,
      "the grant ran but was not recorded, check the vendor's plan before refunding",
    );
    throw err;
  }
  if (recorded) {
    await tidyProblem(order.id, note).catch((err: unknown) => {
      console.error("plan order problem update failed", order.id, err);
    });
    await emailVendor(order, "started");
  } else {
    // Not thrown: a retry cannot record it either, and the vendor may already
    // hold what was written.
    console.error("plan order granted but not confirmed", order.id, ref);
    await notifyFounder(
      `Plan order ${order.id} (${order.planSlug}) was granted but is no longer confirmed, so the grant is not recorded. Check the vendor's plan and any refund.`,
    );
  }
  const email = await vendorEmail(order.vendorId).catch(() => null);
  if (email) await syncVendorEntitlements({ id: order.vendorId, email });
  return recorded;
}
