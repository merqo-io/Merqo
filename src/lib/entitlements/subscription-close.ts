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
