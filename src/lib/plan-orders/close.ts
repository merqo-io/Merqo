import { loadVendorSubscriptions } from "@/lib/entitlements/store";
import {
  claimGrant,
  eventPassExists,
  getOrder,
  readPeriodStart,
  reclaimStaleGrant,
  type GrantActor,
  type PlanOrder,
} from "./store";
import { closeAsRefundedOrder } from "./stuck-store";
import { release, STALE_CLAIM_MS } from "./grant";

/** True when a grant for this order reached the vendor, recorded or not. */
async function reachedVendor(
  order: PlanOrder,
  periodStart: string | null | undefined,
): Promise<boolean> {
  if (order.grantRef && (await eventPassExists(order.grantRef))) return true;
  if (!periodStart) return false;
  // No other order for the plan can hold this start, so a subscription to it
  // showing the start was written for this one.
  const started = Date.parse(periodStart);
  const subs = await loadVendorSubscriptions(order.vendorId);
  return subs.some(
    (sub) =>
      sub.planSlug === order.planSlug &&
      Date.parse(sub.currentPeriodStart) === started,
  );
}

export type CloseOutcome =
  "closed" | "not_closable" | "in_progress" | "delivered";

/** Close a confirmed, ungranted order that an admin has refunded by hand. The
 *  grant claim is taken first, so no grant can run while the order is checked
 *  and closed. */
export async function closeAsRefunded(
  id: string,
  actor: GrantActor,
  now = new Date(),
): Promise<CloseOutcome> {
  const found = await getOrder(id);
  if (found?.status !== "confirmed") return "not_closable";
  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS).toISOString();
  const claimedAt =
    (await claimGrant(id, found.confirmedAt ?? now.toISOString(), actor)) ??
    (await reclaimStaleGrant(id, staleBefore, actor));
  if (!claimedAt) return "in_progress";
  let outcome: CloseOutcome = "in_progress";
  try {
    // Read again: a run may have reserved a pass before the claim was taken.
    const order = (await getOrder(id)) ?? found;
    const periodStart = await readPeriodStart(id);
    if (await reachedVendor(order, periodStart)) outcome = "delivered";
    else if (
      await closeAsRefundedOrder(id, claimedAt, periodStart !== undefined)
    ) {
      outcome = "closed";
    }
  } finally {
    if (outcome !== "closed") await release(found, claimedAt);
  }
  return outcome;
}
