import { createServiceClient } from "@/lib/supabase/server";

async function updateActive(
  vendorId: string,
  subscriptionId: string,
  patch: Record<string, unknown>,
  what: string,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", subscriptionId)
    .eq("vendor_id", vendorId)
    .eq("status", "active")
    .select("id");
  if (error) throw new Error(`${what}: ${error.message}`);
  return (data ?? []).length > 0;
}

/** End one of the vendor's active subscriptions now; false if it was not
 *  theirs. Plan switches and refunds use this: the paid period is over. */
export function endSubscriptionNow(
  vendorId: string,
  subscriptionId: string,
): Promise<boolean> {
  return updateActive(
    vendorId,
    subscriptionId,
    { status: "canceled" },
    "end subscription",
  );
}

/** Cancel at the end of the paid period: the row stays active until
 *  current_period_end, then lapses without grace. False if it was not an
 *  active subscription of theirs. */
export function cancelSubscription(
  vendorId: string,
  subscriptionId: string,
): Promise<boolean> {
  return updateActive(
    vendorId,
    subscriptionId,
    { cancel_at_period_end: true, scheduled_plan_slug: null },
    "cancel subscription",
  );
}
