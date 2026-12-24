import { createServiceClient } from "@/lib/supabase/server";
import { CLOSED_AS_REFUNDED, NOT_GRANTED } from "./problems";

/** Record why a paid order is not granted; `problem` starts with
 *  `NOT_GRANTED`. True only for the run that made the order stuck, so
 *  concurrent and repeated runs alert once. */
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
  const { data, error } = await write()
    .or(`problem.is.null,problem.not.like."${NOT_GRANTED}*"`)
    .select("id");
  if (error) throw new Error(`plan order problem: ${error.message}`);
  if ((data ?? []).length > 0) return true;
  // Already stuck: only the reason may have changed.
  const { error: reasonError } = await write();
  if (reasonError) {
    throw new Error(`plan order problem: ${reasonError.message}`);
  }
  return false;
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
