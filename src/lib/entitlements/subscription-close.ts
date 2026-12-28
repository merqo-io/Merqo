import { createServiceClient } from "@/lib/supabase/server";

async function updateActive(
  vendorId: string,
  subscriptionId: string,
  spec: { patch: Record<string, unknown>; what: string; notAlready?: string },
): Promise<boolean> {
  const { patch, what, notAlready } = spec;
  const supabase = await createServiceClient();
  let query = supabase
    .from("subscriptions")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", subscriptionId)
    .eq("vendor_id", vendorId)
    .eq("status", "active");
  if (notAlready) query = query.eq(notAlready, false);
  const { data, error } = await query.select("id");
  if (error) throw new Error(`${what}: ${error.message}`);
  return (data ?? []).length > 0;
}

/** End one of the vendor's active subscriptions now; false if it was not
 *  theirs. Plan switches and refunds use this: the paid period is over. */
export function endSubscriptionNow(
  vendorId: string,
  subscriptionId: string,
): Promise<boolean> {
  return updateActive(vendorId, subscriptionId, {
    patch: { status: "canceled" },
    what: "end subscription",
  });
}

/**
 * Closes the subscription an upgrade replaces. If that fails, the new row is
 * closed again before the failure is thrown: two active rows would give the
 * vendor both plans, and a retry with a third plan would pass the
 * one-active-row-per-plan index.
 */
export async function closeReplacedSubscription(
  vendorId: string,
  oldId: string,
  newId: string,
): Promise<void> {
  try {
    if (!(await endSubscriptionNow(vendorId, oldId))) {
      throw new Error("upgrade subscription: old plan was already closed");
    }
  } catch (err) {
    await undoUpgrade(vendorId, newId, oldId);
    throw err;
  }
}

// Never throws, so the failure that led here is the one reported.
async function undoUpgrade(
  vendorId: string,
  newId: string,
  oldId: string,
): Promise<void> {
  let cause: unknown = "the new row was not active";
  try {
    if (await endSubscriptionNow(vendorId, newId)) return;
  } catch (err) {
    cause = err;
  }
  console.error("upgrade subscription: could not undo the new plan", {
    vendorId,
    newId,
    oldId,
    cause,
  });
}

/** Cancel at the end of the paid period: the row stays active until
 *  current_period_end, then lapses without grace. False if it was not an
 *  active subscription of theirs. */
export function cancelSubscription(
  vendorId: string,
  subscriptionId: string,
): Promise<boolean> {
  return updateActive(vendorId, subscriptionId, {
    patch: { cancel_at_period_end: true, scheduled_plan_slug: null },
    what: "cancel subscription",
    notAlready: "cancel_at_period_end",
  });
}

/** Flip cancelled-at-period-end rows whose period is over to 'canceled', so
 *  SQL readers of status = 'active' (trial reminders, plan orders) agree with
 *  the app. Returns how many rows it closed. */
export async function closeLapsedCancellations(
  now = new Date(),
): Promise<number> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .update({ status: "canceled", updated_at: now.toISOString() })
    .eq("status", "active")
    .eq("cancel_at_period_end", true)
    .lte("current_period_end", now.toISOString())
    .select("id");
  if (error) throw new Error(`close lapsed cancellations: ${error.message}`);
  return (data ?? []).length;
}
