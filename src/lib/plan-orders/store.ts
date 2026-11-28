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
}

const COLUMNS =
  "id, vendor_id, plan_slug, amount_cents, status, paykit_transaction_id, pay_url, grant_ref, created_at, confirmed_at, granted_at";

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

/** Orders that can still move: not granted, cancelled or expired. */
export async function listOpenOrders(vendorId?: string): Promise<PlanOrder[]> {
  const supabase = await createServiceClient();
  let query = supabase
    .from("plan_orders")
    .select(COLUMNS)
    .in("status", ["pending", "paid_claimed", "confirmed"])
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

/** Take the one-time right to grant a confirmed order: only the run that sets
 *  `granted_at` from null proceeds. */
export async function claimGrant(
  id: string,
  confirmedAt: string,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({
      status: "confirmed",
      confirmed_at: confirmedAt,
      granted_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("status", ["pending", "paid_claimed", "confirmed"])
    .is("granted_at", null)
    .select("id");
  if (error) throw new Error(`plan order claim: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Give the claim back after a failed grant so the next run retries. */
export async function releaseGrant(id: string): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({ granted_at: null })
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

export async function vendorEmail(vendorId: string): Promise<string | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.auth.admin.getUserById(vendorId);
  if (error) throw new Error(`vendor email: ${error.message}`);
  return data.user?.email ?? null;
}
