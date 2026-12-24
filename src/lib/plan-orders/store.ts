import { createServerClient, createServiceClient } from "@/lib/supabase/server";
import { CLOSED_AS_REFUNDED, PAID_AFTER_CANCEL } from "./problems";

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
/** 30 days after a cancel, plus the 7 an order can stay pending before it. */
const CANCELLED_CHECK_DAYS = 37;
const CANCELLED_PAGE_SIZE = 100;
/** A return visit looks each one up in paykit inside a redirect. */
const VENDOR_CANCELLED_CHECK_LIMIT = 5;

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

/** Record the grant on a confirmed order. False when the order has since left
 *  that status, for instance closed by an admin while this run was still
 *  granting. */
export async function markGranted(
  id: string,
  grantRef: string,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({ status: "granted", grant_ref: grantRef })
    .eq("id", id)
    .eq("status", "confirmed")
    .select("id");
  if (error) throw new Error(`plan order grant mark: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Record, or clear with null, a note on an order. A cancelled order is left
 *  alone, so a run that read it while open cannot erase why it was closed. */
export async function setProblem(
  id: string,
  problem: string | null,
): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({ problem })
    .eq("id", id)
    .neq("status", "cancelled");
  if (error) throw new Error(`plan order problem: ${error.message}`);
}

/** How many orders the vendor has created since `since`, in any status. */
export async function countOrdersSince(
  vendorId: string,
  since: string,
): Promise<number> {
  const supabase = await createServiceClient();
  const { count, error } = await supabase
    .from("plan_orders")
    .select("id", { count: "exact", head: true })
    .eq("vendor_id", vendorId)
    .gte("created_at", since);
  if (error) throw new Error(`plan orders count: ${error.message}`);
  return count ?? 0;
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

/** Postgres and PostgREST codes for a column that is not there yet: hosted
 *  migrations are applied by hand, so the code can run ahead of `0059`. */
const MISSING_COLUMN = ["42703", "PGRST204"];

/** False only while `plan_orders.period_start` does not exist. Any other
 *  failure throws. */
export async function periodStartSupported(): Promise<boolean> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .select("period_start")
    .limit(1);
  if (!error) return true;
  if (MISSING_COLUMN.includes(error.code)) return false;
  throw new Error(`plan order read: ${error.message}`);
}

/** The period start fixed on an order, null when none is yet, and undefined
 *  while the column does not exist. */
export async function readPeriodStart(
  id: string,
): Promise<string | null | undefined> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .select("period_start")
    .eq("id", id)
    .single();
  if (error) {
    if (MISSING_COLUMN.includes(error.code)) return undefined;
    throw new Error(`plan order read: ${error.message}`);
  }
  return (data as { period_start: string | null }).period_start;
}

/** Fix the start of the period this order pays for, before granting it, so a
 *  retry after a crash writes the same period. The first write wins and is the
 *  one returned. Null when a unique index refuses it: another order for the
 *  plan is being granted, or already holds that start. */
export async function reservePeriodStart(
  id: string,
  candidate: string,
): Promise<string | null> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({ period_start: candidate })
    .eq("id", id)
    .is("period_start", null);
  if (error) {
    if (error.code === "23505") return null;
    throw new Error(`plan order period: ${error.message}`);
  }
  const start = await readPeriodStart(id);
  if (!start) throw new Error("plan order period: no period start");
  return start;
}

/** Move a fixed period start. Only the run holding the claim taken at
 *  `claimedAt` may; any other throws. */
export async function replacePeriodStart(
  id: string,
  claimedAt: string,
  start: string,
): Promise<void> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({ period_start: start })
    .eq("id", id)
    .eq("granted_at", claimedAt)
    .select("id");
  if (error) throw new Error(`plan order period: ${error.message}`);
  if ((data ?? []).length === 0) {
    throw new Error("plan order period: claim no longer held");
  }
}

/** The id of another paid order for the plan that has a period start fixed but
 *  no recorded grant, or null. Granting past it would let its retry overwrite
 *  this one. */
export async function unfinishedGrant(
  vendorId: string,
  planSlug: string,
  orderId: string,
): Promise<string | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .select("id")
    .eq("vendor_id", vendorId)
    .eq("plan_slug", planSlug)
    .eq("status", "confirmed")
    .not("period_start", "is", null)
    .neq("id", orderId)
    .limit(1);
  if (error) throw new Error(`plan order read: ${error.message}`);
  return ((data ?? []) as { id: string }[])[0]?.id ?? null;
}

/** Cancelled orders that had a payment page and may still be found paid:
 *  neither flagged already nor closed as refunded. A cancel can only happen
 *  while an order is young, so the creation date bounds how long ago it was
 *  cancelled. */
function cancelledCheckouts(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
) {
  const cutoff = new Date(
    Date.now() - CANCELLED_CHECK_DAYS * 86_400_000,
  ).toISOString();
  return supabase
    .from("plan_orders")
    .select(COLUMNS)
    .eq("status", "cancelled")
    .not("paykit_transaction_id", "is", null)
    .gte("created_at", cutoff)
    .or(
      `problem.is.null,problem.not.in.("${PAID_AFTER_CANCEL}","${CLOSED_AS_REFUNDED}")`,
    );
}

/** One page of them for the sweep, in id order. Pass the last id seen to get
 *  the next: flagged rows leave the filter, which would shift offset pages.
 *  An empty page is the end. */
export async function listCancelledCheckouts(
  after?: string,
): Promise<PlanOrder[]> {
  let query = cancelledCheckouts(await createServiceClient())
    .order("id", { ascending: true })
    .limit(CANCELLED_PAGE_SIZE);
  if (after) query = query.gt("id", after);
  const { data, error } = await query;
  if (error) throw new Error(`plan orders read: ${error.message}`);
  return ((data ?? []) as Row[]).map(toOrder);
}

/** The vendor's newest few of them. */
export async function listVendorCancelledCheckouts(
  vendorId: string,
): Promise<PlanOrder[]> {
  const { data, error } = await cancelledCheckouts(await createServiceClient())
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false })
    .limit(VENDOR_CANCELLED_CHECK_LIMIT);
  if (error) throw new Error(`plan orders read: ${error.message}`);
  return ((data ?? []) as Row[]).map(toOrder);
}

/** Set a problem on a cancelled order. True only for the run that changed it,
 *  so whatever follows happens once. */
export async function flagCancelledOrder(
  id: string,
  problem: string,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const write = () =>
    supabase
      .from("plan_orders")
      .update({ problem })
      .eq("id", id)
      .eq("status", "cancelled");
  // Two writes with plain filters: PostgREST before 14.4 also applies a root
  // `or` to the returned row, which fails the whole update.
  const changed = async (query: ReturnType<typeof write>) => {
    const { data, error } = await query.select("id");
    if (error) throw new Error(`plan order problem: ${error.message}`);
    return (data ?? []).length > 0;
  };
  return (
    (await changed(write().is("problem", null))) ||
    changed(write().neq("problem", problem))
  );
}

/** A granted event pass that is still running. */
export interface ActivePass {
  grantRef: string;
  endsAt: string;
}

/** The still-running passes behind a vendor's granted orders. Scoped by
 *  `vendor_id` as well as by id because this reads through the service role,
 *  which bypasses RLS. */
export async function listActivePasses(
  vendorId: string,
  grantRefs: string[],
): Promise<ActivePass[]> {
  if (grantRefs.length === 0) return [];
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("event_passes")
    .select("id, ends_at")
    .eq("vendor_id", vendorId)
    .eq("status", "active")
    .gt("ends_at", new Date().toISOString())
    .in("id", grantRefs);
  if (error) throw new Error(`event pass read: ${error.message}`);
  return ((data ?? []) as { id: string; ends_at: string }[]).map((r) => ({
    grantRef: r.id,
    endsAt: r.ends_at,
  }));
}

export async function vendorEmail(vendorId: string): Promise<string | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.auth.admin.getUserById(vendorId);
  if (error) throw new Error(`vendor email: ${error.message}`);
  return data.user?.email ?? null;
}
