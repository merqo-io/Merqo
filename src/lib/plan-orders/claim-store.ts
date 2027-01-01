import { createServiceClient } from "@/lib/supabase/server";
import { COLUMNS, toOrder, type PlanOrder, type Row } from "./store";

/** Orders the vendor marked as paid that wait for a confirmation, oldest
 *  first. */
export async function listClaimedOrders(): Promise<PlanOrder[]> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .select(COLUMNS)
    .eq("status", "paid_claimed")
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error(`plan orders read: ${error.message}`);
  return ((data ?? []) as Row[]).map(toOrder);
}

/** Put a paid-claimed order back to pending. "blocked" when the vendor has a
 *  newer pending order for the plan, which the one-pending index refuses. */
export async function returnToPending(
  id: string,
): Promise<"moved" | "blocked" | "lost"> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("plan_orders")
    .update({ status: "pending" })
    .eq("id", id)
    .eq("status", "paid_claimed")
    .select("id");
  if (error) {
    if (error.code === "23505") return "blocked";
    throw new Error(`plan order update: ${error.message}`);
  }
  return (data ?? []).length > 0 ? "moved" : "lost";
}
