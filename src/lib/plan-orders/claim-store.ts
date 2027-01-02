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
