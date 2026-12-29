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
 * Closes the subscription an upgrade replaces. If the old row stays open, the
 * new row is closed again before the failure is thrown: two active rows would
 * give the vendor both plans, and a retry with a third plan would pass the
 * one-active-row-per-plan index.
 *
 * An error does not prove the old row stayed open, since the response to a
 * committed close can be lost, so it is read again. A closed old row means the
 * upgrade went through. If it cannot be read, both rows are left alone and
 * logged: a short overlap costs less than a vendor losing a paid plan.
 */
export async function closeReplacedSubscription(
  vendorId: string,
  oldId: string,
  newId: string,
): Promise<void> {
  let closed: boolean;
  try {
    closed = await endSubscriptionNow(vendorId, oldId);
  } catch (err) {
    const status = await readStatus(vendorId, oldId);
    if (status === "canceled") return;
    if (status === "active") {
      await undoUpgrade(vendorId, newId, oldId);
    } else {
      console.error("upgrade subscription: old plan state unknown", {
        vendorId,
        oldId,
        newId,
      });
    }
    throw err;
  }
  if (!closed) {
    await undoUpgrade(vendorId, newId, oldId);
    throw new Error("upgrade subscription: old plan was already closed");
  }
}

// Never throws; undefined when the row is missing or cannot be read.
async function readStatus(
  vendorId: string,
  subscriptionId: string,
): Promise<string | undefined> {
  try {
    const supabase = await createServiceClient();
    const { data, error } = await supabase
      .from("subscriptions")
      .select("status")
      .eq("id", subscriptionId)
      .eq("vendor_id", vendorId)
      .maybeSingle();
    if (error) return undefined;
    return data?.status as string | undefined;
  } catch {
    return undefined;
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
