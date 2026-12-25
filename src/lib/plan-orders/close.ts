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
import {
  closeAsRefundedOrder,
  markClosing,
  removeClosingMarker,
} from "./stuck-store";
import {
  closingMarker,
  isClosing,
  PAYKIT_MISMATCH,
  problemBeforeClosing,
} from "./problems";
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
  "closed" | "not_closable" | "in_progress" | "delivered" | "unfinished";

/** True for an open order an admin may close: confirmed, paid with a PayKit
 *  mismatch, or already being closed. */
export function isClosable(order: PlanOrder): boolean {
  if (!["pending", "paid_claimed", "confirmed"].includes(order.status)) {
    return false;
  }
  return (
    order.status === "confirmed" ||
    isClosing(order.problem) ||
    (order.problem?.startsWith(PAYKIT_MISMATCH) ?? false)
  );
}

/** Close an ungranted order that an admin has refunded by hand. The closing
 *  marker goes on first, so a run that dies part way leaves an order that is
 *  never granted and can be closed again. The grant claim then keeps any grant
 *  out while the order is checked and closed. `unfinished` means the marker
 *  stayed and the order is still open; a throw means it may still be granted. */
export async function closeAsRefunded(
  id: string,
  actor: GrantActor,
  now = new Date(),
): Promise<CloseOutcome> {
  const found = await getOrder(id);
  if (!found || !isClosable(found)) return "not_closable";
  const resumed = isClosing(found.problem);
  const marker =
    resumed && found.problem ? found.problem : closingMarker(found.problem);
  if (!resumed && !(await markClosing(id, found.problem, marker))) {
    return "in_progress";
  }
  try {
    const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS).toISOString();
    const claimedAt =
      (await claimGrant(id, found.confirmedAt ?? now.toISOString(), actor)) ??
      (await reclaimStaleGrant(id, staleBefore, actor));
    if (!claimedAt) {
      // A marker left by an earlier attempt stays: the refund still stands.
      if (!resumed) await removeClosingMarker(id, marker, found.problem);
      return "in_progress";
    }
    return await closeClaimed(found, claimedAt, marker);
  } catch (err) {
    console.error("plan order close unfinished", id, err);
    return "unfinished";
  }
}

async function closeClaimed(
  found: PlanOrder,
  claimedAt: string,
  marker: string,
): Promise<CloseOutcome> {
  const { id } = found;
  let outcome: CloseOutcome = "unfinished";
  try {
    // Read again: a run may have reserved a pass before the claim was taken.
    const order = (await getOrder(id)) ?? found;
    const periodStart = await readPeriodStart(id);
    if (await reachedVendor(order, periodStart)) {
      await removeClosingMarker(id, marker, problemBeforeClosing(marker));
      outcome = "delivered";
    } else if (
      await closeAsRefundedOrder(id, claimedAt, periodStart !== undefined)
    ) {
      outcome = "closed";
    }
  } finally {
    if (outcome !== "closed") await release(found, claimedAt);
  }
  return outcome;
}
