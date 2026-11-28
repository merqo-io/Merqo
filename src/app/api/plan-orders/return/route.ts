import { NextResponse } from "next/server";
import { loadVendorContext } from "@/lib/vendor";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { reconcileOpenOrders } from "@/lib/plan-orders/service";

export const dynamic = "force-dynamic";

/** Where paykit's pay page sends the vendor back. Checks only the signed-in
 *  vendor's own open orders, then lands on the dashboard. */
export async function GET(request: Request): Promise<Response> {
  if (!planOrdersEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const { user } = await loadVendorContext();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  try {
    await reconcileOpenOrders({ by: "return" }, user.id);
  } catch (err) {
    console.error("plan order return reconcile failed", err);
  }
  return NextResponse.redirect(new URL("/dashboard?plan_order=1", request.url));
}
