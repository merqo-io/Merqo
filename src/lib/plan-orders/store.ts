import { createServerClient, createServiceClient } from "@/lib/supabase/server";

export const PLAN_ORDER_STATUSES = [
  "pending",
  "paid_claimed",
  "confirmed",
  "granted",
  "cancelled",
  "expired",
] as const;
export type PlanOrderStatus = (typeof PLAN_ORDER_STATUSES)[number];

export interface PlanOrder {
  id: string;
  vendorId: string;
  planSlug: string;
  amountCents: number;
  interval: "month" | "year";
  founder: boolean;
  status: PlanOrderStatus;
  paykitTransactionId: string | null;
  payUrl: string | null;
  grantRef: string | null;
  createdAt: string;
  confirmedAt: string | null;
  grantedAt: string | null;
  grantedBy: GrantedBy | null;
  grantedByAdminId: string | null;
  problem: string | null;
}

export type GrantedBy = "cron" | "return" | "admin";

/** Who is driving a grant; the admin id is kept when an admin does. */
export interface GrantActor {
  by: GrantedBy;
  adminId?: string;
}

const LATE_PAYMENT_DAYS = 30;

const COLUMNS =
  "id, vendor_id, plan_slug, amount_cents, interval, founder, status, paykit_transaction_id, pay_url, grant_ref, created_at, confirmed_at, granted_at, granted_by, granted_by_admin_id, problem";

interface Row {
  id: string;
  vendor_id: string;
  plan_slug: string;
  amount_cents: number;
  interval: "month" | "year";
  founder: boolean;
  status: PlanOrderStatus;
  paykit_transaction_id: string | null;
  pay_url: string | null;
  grant_ref: string | null;
  created_at: string;
  confirmed_at: string | null;
  granted_at: string | null;
  granted_by: GrantedBy | null;
  granted_by_admin_id: string | null;
  problem: string | null;
}

function toOrder(r: Row): PlanOrder {
  return {
    id: r.id,
    vendorId: r.vendor_id,
    planSlug: r.plan_slug,
    amountCents: r.amount_cents,
    interval: r.interval,
    founder: r.founder,
    status: r.status,
    paykitTransactionId: r.paykit_transaction_id,
    payUrl: r.pay_url,
    grantRef: r.grant_ref,
    createdAt: r.created_at,
    confirmedAt: r.confirmed_at,
    grantedAt: r.granted_at,
    grantedBy: r.granted_by,
    grantedByAdminId: r.granted_by_admin_id,
    problem: r.problem,
  };
}

/** The signed-in vendor's own orders. Uses the session client so RLS, not
 *  this code, decides which rows come back. */
export async function listOwnOrders(): Promise<PlanOrder[]> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`plan orders read: ${error.message}`);
  return ((data ?? []) as Row[]).map(toOrder);
}

export async function listRecentOrders(limit: number): Promise<PlanOrder[]> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`plan orders read: ${error.message}`);
  return ((data ?? []) as Row[]).map(toOrder);
}

/** Orders that can still move: not granted or cancelled. Orders that expired
 *  within `LATE_PAYMENT_DAYS` stay in so a payment made after the deadline is
 *  still granted. */
export async function listOpenOrders(vendorId?: string): Promise<PlanOrder[]> {
  const supabase = await createServiceClient();
  const lateCutoff = new Date(
    Date.now() - LATE_PAYMENT_DAYS * 86_400_000,
  ).toISOString();
  let query = supabase
    .from("plan_orders")
    .select(COLUMNS)
    .or(
      `status.in.(pending,paid_claimed,confirmed),and(status.eq.expired,created_at.gte.${lateCutoff})`,
    )
    .order("created_at", { ascending: true })
    .limit(200);
  if (vendorId) query = query.eq("vendor_id", vendorId);
  const { data, error } = await query;
  if (error) throw new Error(`plan orders read: ${error.message}`);
  return ((data ?? []) as Row[]).map(toOrder);
}

export async function getOrder(id: string): Promise<PlanOrder | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`plan order read: ${error.message}`);
  return data ? toOrder(data as Row) : null;
}

export async function findPendingOrder(
  vendorId: string,
  planSlug: string,
  interval: "month" | "year",
): Promise<PlanOrder | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .select(COLUMNS)
    .eq("vendor_id", vendorId)
    .eq("plan_slug", planSlug)
    .eq("interval", interval)
    .eq("status", "pending")
    .maybeSingle();
  if (error) throw new Error(`plan order read: ${error.message}`);
  return data ? toOrder(data as Row) : null;
}

/** Insert a pending order; null when the vendor already has one for the plan
 *  (the unique partial index), so the caller reuses it. */
export async function insertOrder(input: {
  vendorId: string;
  planSlug: string;
  amountCents: number;
  interval: "month" | "year";
  founder: boolean;
}): Promise<PlanOrder | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .insert({
      vendor_id: input.vendorId,
      plan_slug: input.planSlug,
      amount_cents: input.amountCents,
      interval: input.interval,
      founder: input.founder,
    })
    .select(COLUMNS)
    .single();
  if (error) {
    if (error.code === "23505") return null;
    throw new Error(`plan order insert: ${error.message}`);
  }
  return toOrder(data as Row);
}

export async function setCheckout(
  id: string,
  transactionId: string,
  payUrl: string | null,
): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({ paykit_transaction_id: transactionId, pay_url: payUrl })
    .eq("id", id);
  if (error) throw new Error(`plan order update: ${error.message}`);
}

/** Move an order from one of `from` to `to`; false when another run got there
 *  first, which is what makes every transition safe to race. */
export async function transition(
  id: string,
  from: PlanOrderStatus[],
  patch: { status: PlanOrderStatus; confirmedAt?: string },
): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({
      status: patch.status,
      ...(patch.confirmedAt ? { confirmed_at: patch.confirmedAt } : {}),
    })
    .eq("id", id)
    .in("status", from)
    .select("id");
  if (error) throw new Error(`plan order update: ${error.message}`);
  return (data ?? []).length > 0;
}

function actorColumns(actor: GrantActor) {
  return {
    granted_by: actor.by,
    granted_by_admin_id: actor.adminId ?? null,
  };
}

/** Take the one-time right to grant a confirmed order: only the run that sets
 *  `granted_at` from null proceeds. A late payment on an expired order
 *  counts. Returns this run's claim timestamp, or null when another run holds
 *  the claim. */
export async function claimGrant(
  id: string,
  confirmedAt: string,
  actor: GrantActor,
): Promise<string | null> {
  const supabase = await createServiceClient();
  const claimedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({
      status: "confirmed",
      confirmed_at: confirmedAt,
      granted_at: claimedAt,
      ...actorColumns(actor),
    })
    .eq("id", id)
    .in("status", ["pending", "paid_claimed", "confirmed", "expired"])
    .is("granted_at", null)
    .select("id");
  if (error) throw new Error(`plan order claim: ${error.message}`);
  return (data ?? []).length > 0 ? claimedAt : null;
}

/** Take over a claim whose run died before it finished: still confirmed (not
 *  granted) and claimed at or before `staleBefore`. Returns this run's claim
 *  timestamp, or null. */
export async function reclaimStaleGrant(
  id: string,
  staleBefore: string,
  actor: GrantActor,
): Promise<string | null> {
  const supabase = await createServiceClient();
  const claimedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({
      granted_at: claimedAt,
      ...actorColumns(actor),
    })
    .eq("id", id)
    .eq("status", "confirmed")
    .lte("granted_at", staleBefore)
    .select("id");
  if (error) throw new Error(`plan order reclaim: ${error.message}`);
  return (data ?? []).length > 0 ? claimedAt : null;
}

/** Give back the claim taken at `claimedAt` after a failed grant so the next
 *  run retries. A claim another run has since taken is left alone. */
export async function releaseGrant(
  id: string,
  claimedAt: string,
): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({
      granted_at: null,
      granted_by: null,
      granted_by_admin_id: null,
    })
    .eq("id", id)
    .eq("status", "confirmed")
    .eq("granted_at", claimedAt);
  if (error) throw new Error(`plan order release: ${error.message}`);
}

export async function markGranted(id: string, grantRef: string): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({ status: "granted", grant_ref: grantRef })
    .eq("id", id);
  if (error) throw new Error(`plan order grant mark: ${error.message}`);
}

/** Record, or clear with null, why an order cannot be granted. */
export async function setProblem(
  id: string,
  problem: string | null,
): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({ problem })
    .eq("id", id);
  if (error) throw new Error(`plan order problem: ${error.message}`);
}

/** Fix the id of the event pass this order will mint, before minting it, so
 *  a retry after a crash finds the same pass. The first reservation wins and
 *  is the one returned. */
export async function reserveGrantRef(
  id: string,
  candidate: string,
): Promise<string> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({ grant_ref: candidate })
    .eq("id", id)
    .is("grant_ref", null);
  if (error) throw new Error(`plan order reserve: ${error.message}`);
  const { data, error: readError } = await supabase
    .from("plan_orders")
    .select("grant_ref")
    .eq("id", id)
    .single();
  if (readError) throw new Error(`plan order read: ${readError.message}`);
  const ref = (data as { grant_ref: string | null }).grant_ref;
  if (!ref) throw new Error("plan order reserve: no grant reference");
  return ref;
}

export async function eventPassExists(passId: string): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("event_passes")
    .select("id")
    .eq("id", passId)
    .maybeSingle();
  if (error) throw new Error(`event pass read: ${error.message}`);
  return data !== null;
}

/** What a granted order currently gives the vendor. */
export interface ActiveHolding {
  grantRef: string;
  kind: "event_pass" | "subscription";
  endsAt: string;
}

/** The still-running passes and subscriptions behind a vendor's granted
 *  orders. Scoped by `vendor_id` as well as by id because this reads through
 *  the service role, which bypasses RLS. A grant ref is an event pass id or a
 *  subscription id, so both tables are asked and only one ever answers. */
export async function listActiveHoldings(
  vendorId: string,
  grantRefs: string[],
): Promise<ActiveHolding[]> {
  if (grantRefs.length === 0) return [];
  const supabase = await createServiceClient();
  const [passes, subs] = await Promise.all([
    supabase
      .from("event_passes")
      .select("id, ends_at")
      .eq("vendor_id", vendorId)
      .eq("status", "active")
      .gt("ends_at", new Date().toISOString())
      .in("id", grantRefs),
    supabase
      .from("subscriptions")
      .select("id, current_period_end")
      .eq("vendor_id", vendorId)
      .eq("status", "active")
      .in("id", grantRefs),
  ]);
  if (passes.error) throw new Error(`event pass read: ${passes.error.message}`);
  if (subs.error) throw new Error(`subscription read: ${subs.error.message}`);
  return [
    ...((passes.data ?? []) as { id: string; ends_at: string }[]).map((r) => ({
      grantRef: r.id,
      kind: "event_pass" as const,
      endsAt: r.ends_at,
    })),
    ...((subs.data ?? []) as { id: string; current_period_end: string }[]).map(
      (r) => ({
        grantRef: r.id,
        kind: "subscription" as const,
        endsAt: r.current_period_end,
      }),
    ),
  ];
}

export async function vendorEmail(vendorId: string): Promise<string | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.auth.admin.getUserById(vendorId);
  if (error) throw new Error(`vendor email: ${error.message}`);
  return data.user?.email ?? null;
}
