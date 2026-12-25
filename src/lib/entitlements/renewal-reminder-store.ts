import { createServiceClient } from "@/lib/supabase/server";

// Called only by the daily cron, through the service client: vendors have no
// write access to subscriptions.

/** Postgres and PostgREST codes for the function or column of `0060` not being
 *  there: hosted migrations are applied by hand, after the code ships. */
const NOT_MIGRATED = ["42703", "42883", "PGRST202", "PGRST204"];

export interface RenewalDue {
  subscriptionId: string;
  vendorId: string;
  planSlug: string;
  periodEnd: string;
  email: string;
}

/** Hand-renewed subscriptions ending in (from, to] with no reminder for that
 *  end yet, or null while migration `0060` is not applied. */
export async function loadRenewalsDue(
  from: Date,
  to: Date,
): Promise<RenewalDue[] | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.rpc("plan_renewals_due", {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  if (error) {
    if (NOT_MIGRATED.includes(error.code)) return null;
    throw new Error(`renewals due: ${error.message}`);
  }
  return (
    (data ?? []) as {
      subscription_id: string;
      vendor_id: string;
      plan_slug: string;
      period_end: string;
      email: string;
    }[]
  ).map((r) => ({
    subscriptionId: r.subscription_id,
    vendorId: r.vendor_id,
    planSlug: r.plan_slug,
    periodEnd: r.period_end,
    email: r.email,
  }));
}

/** Mark this period end as reminded. False when another run got there first or
 *  the subscription has since been renewed or cancelled. */
export async function claimRenewalReminder(
  subscriptionId: string,
  periodEnd: string,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const write = () =>
    supabase
      .from("subscriptions")
      .update({ renewal_reminded_period_end: periodEnd })
      .eq("id", subscriptionId)
      .eq("status", "active")
      .eq("cancel_at_period_end", false)
      .eq("current_period_end", periodEnd);
  // Two writes with plain filters: PostgREST before 14.4 also applies a root
  // `or` to the returned row, which fails the whole update.
  const changed = async (query: ReturnType<typeof write>) => {
    const { data, error } = await query.select("id");
    if (error) throw new Error(`renewal reminder claim: ${error.message}`);
    return (data ?? []).length > 0;
  };
  if (await changed(write().is("renewal_reminded_period_end", null))) {
    return true;
  }
  return changed(write().neq("renewal_reminded_period_end", periodEnd));
}

/** Undo a claim whose email was not sent, so the next run retries. */
export async function releaseRenewalReminder(
  subscriptionId: string,
  periodEnd: string,
): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("subscriptions")
    .update({ renewal_reminded_period_end: null })
    .eq("id", subscriptionId)
    .eq("renewal_reminded_period_end", periodEnd);
  if (error) throw new Error(`renewal reminder release: ${error.message}`);
}
