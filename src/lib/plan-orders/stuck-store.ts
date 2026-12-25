import { createServiceClient } from "@/lib/supabase/server";
import {
  ALERT_NOT_SENT,
  CLOSED_AS_REFUNDED,
  CLOSING_AS_REFUNDED,
  NOT_GRANTED,
  problemBeforeClosing,
} from "./problems";

/** Run a filtered update; true when it changed a row. */
async function changed(query: {
  select: (columns: string) => PromiseLike<{
    data: unknown[] | null;
    error: { message: string } | null;
  }>;
}): Promise<boolean> {
  const { data, error } = await query.select("id");
  if (error) throw new Error(`plan order problem: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Record why a paid order is not granted; `problem` starts with
 *  `NOT_GRANTED`. True only for the run that made the order stuck, or that
 *  took over an alert which did not send, so concurrent and repeated runs
 *  alert once. */
export async function raiseStuckProblem(
  id: string,
  problem: string,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const write = () =>
    supabase
      .from("plan_orders")
      .update({ problem })
      .eq("id", id)
      .not("status", "in", "(granted,cancelled)");
  // Two writes with plain filters: PostgREST before 14.4 also applies a root
  // `or` to the returned row, which fails the whole update.
  if (await changed(write().is("problem", null))) return true;
  const stuck = `${NOT_GRANTED}%`;
  const note = write()
    .not("problem", "like", stuck)
    .not("problem", "like", `${CLOSING_AS_REFUNDED}%`);
  if (await changed(note)) return true;
  const unsent = `${stuck}${ALERT_NOT_SENT}`;
  if (await changed(write().like("problem", unsent))) return true;
  // Already stuck: only the reason may have changed.
  const { error } = await write().like("problem", stuck);
  if (error) throw new Error(`plan order problem: ${error.message}`);
  return false;
}

/** Record that the alert for `problem` did not send. A stuck reason may have
 *  been reworded by another run since, so any stuck text takes the mark. */
export async function markAlertUnsent(
  id: string,
  problem: string,
): Promise<void> {
  const supabase = await createServiceClient();
  const update = supabase
    .from("plan_orders")
    .update({ problem: `${problem}${ALERT_NOT_SENT}` })
    .eq("id", id);
  const { error } = await (problem.startsWith(NOT_GRANTED)
    ? update.like("problem", `${NOT_GRANTED}%`)
    : update.eq("problem", problem));
  if (error) throw new Error(`plan order alert: ${error.message}`);
}

/** Put the closing marker on a still-open order. False when the order closed
 *  or its problem changed since `previous` was read. */
export async function markClosing(
  id: string,
  previous: string | null,
  marker: string,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const update = supabase
    .from("plan_orders")
    .update({ problem: marker })
    .eq("id", id)
    .in("status", ["pending", "paid_claimed", "confirmed", "expired"]);
  const { data, error } = await (
    previous === null
      ? update.is("problem", null)
      : update.eq("problem", previous)
  ).select("id");
  if (error) throw new Error(`plan order closing: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Replace the closing marker with `problem`, so grants resume. */
export async function removeClosingMarker(
  id: string,
  marker: string,
  problem: string | null,
): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({ problem })
    .eq("id", id)
    .eq("problem", marker);
  if (error) throw new Error(`plan order closing: ${error.message}`);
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
  return (
    (await changed(write().is("problem", null))) ||
    changed(write().neq("problem", problem))
  );
}

/** Take a closing marker off a granted order, putting back what it replaced.
 *  Only a granted one: no close can be written on it again. */
export async function clearGrantedMarker(id: string): Promise<void> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .select("problem")
    .eq("id", id)
    .eq("status", "granted")
    .like("problem", `${CLOSING_AS_REFUNDED}%`)
    .maybeSingle();
  if (error) throw new Error(`plan order problem: ${error.message}`);
  const marker = (data as { problem: string } | null)?.problem;
  if (!marker) return;
  const { error: writeError } = await supabase
    .from("plan_orders")
    .update({ problem: problemBeforeClosing(marker) })
    .eq("id", id)
    .eq("status", "granted")
    .eq("problem", marker);
  if (writeError) {
    throw new Error(`plan order problem: ${writeError.message}`);
  }
}

/** Drop the reason an order was not granted, keeping any other note. */
export async function clearStuckProblem(id: string): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("plan_orders")
    .update({ problem: null })
    .eq("id", id)
    .like("problem", `${NOT_GRANTED}%`);
  if (error) throw new Error(`plan order problem: ${error.message}`);
}

/** Close the confirmed order whose claim was taken at `claimedAt`. The period
 *  start is freed so the vendor's next renewal can hold it. False when the
 *  claim is no longer this run's. */
export async function closeAsRefundedOrder(
  id: string,
  claimedAt: string,
  hasPeriodStart: boolean,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({
      status: "cancelled",
      problem: CLOSED_AS_REFUNDED,
      granted_at: null,
      granted_by: null,
      granted_by_admin_id: null,
      ...(hasPeriodStart ? { period_start: null } : {}),
    })
    .eq("id", id)
    .eq("status", "confirmed")
    .eq("granted_at", claimedAt)
    .select("id");
  if (error) throw new Error(`plan order close: ${error.message}`);
  return (data ?? []).length > 0;
}
