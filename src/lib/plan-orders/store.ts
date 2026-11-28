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
  "id, vendor_id, plan_slug, amount_cents, status, paykit_transaction_id, pay_url, grant_ref, created_at, confirmed_at, granted_at, granted_by, granted_by_admin_id, problem";

interface Row {
  id: string;
  vendor_id: string;
  plan_slug: string;
  amount_cents: number;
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
): Promise<PlanOrder | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .select(COLUMNS)
    .eq("vendor_id", vendorId)
    .eq("plan_slug", planSlug)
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
}): Promise<PlanOrder | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .insert({
      vendor_id: input.vendorId,
      plan_slug: input.planSlug,
      amount_cents: input.amountCents,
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
 *  counts. */
export async function claimGrant(
  id: string,
  confirmedAt: string,
  actor: GrantActor,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({
      status: "confirmed",
      confirmed_at: confirmedAt,
      granted_at: new Date().toISOString(),
      ...actorColumns(actor),
    })
    .eq("id", id)
    .in("status", ["pending", "paid_claimed", "confirmed", "expired"])
    .is("granted_at", null)
    .select("id");
  if (error) throw new Error(`plan order claim: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Take over a claim whose run died before it recorded a grant: still
 *  confirmed, no grant reference, claimed at or before `staleBefore`. */
export async function reclaimStaleGrant(
  id: string,
  staleBefore: string,
  actor: GrantActor,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({
      granted_at: new Date().toISOString(),
      ...actorColumns(actor),
    })
    .eq("id", id)
    .eq("status", "confirmed")
    .is("grant_ref", null)
    .lte("granted_at", staleBefore)
    .select("id");
  if (error) throw new Error(`plan order reclaim: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Give the claim back after a failed grant so the next run retries. */
export async function releaseGrant(id: string): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({
      granted_at: null,
      granted_by: null,
      granted_by_admin_id: null,
    })
    .eq("id", id)
    .eq("status", "confirmed");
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

/** An event pass this order already minted before its run died. Passes are
 *  matched on vendor, creator and prepaid amount from the order's confirmation
 *  on, skipping any pass another order already recorded as its grant. */
export async function findMintedEventPass(
  order: PlanOrder,
): Promise<string | null> {
  if (!order.confirmedAt) return null;
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("event_passes")
    .select("id")
    .eq("vendor_id", order.vendorId)
    .eq("created_by", order.vendorId)
    .eq("prepaid_cents", order.amountCents)
    .gte("created_at", order.confirmedAt)
    .order("created_at", { ascending: true })
    .limit(20);
  if (error) throw new Error(`event pass read: ${error.message}`);
  const ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
  if (ids.length === 0) return null;
  const { data: used, error: usedError } = await supabase
    .from("plan_orders")
    .select("grant_ref")
    .in("grant_ref", ids);
  if (usedError) throw new Error(`plan order read: ${usedError.message}`);
  const taken = new Set(
    ((used ?? []) as { grant_ref: string }[]).map((r) => r.grant_ref),
  );
  return ids.find((id) => !taken.has(id)) ?? null;
}

export async function vendorEmail(vendorId: string): Promise<string | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.auth.admin.getUserById(vendorId);
  if (error) throw new Error(`vendor email: ${error.message}`);
  return data.user?.email ?? null;
}
