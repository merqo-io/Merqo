"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { loadVendorContext } from "@/lib/vendor";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { startPlanOrder } from "@/lib/plan-orders/service";

export type PlanOrderActionResult =
  { success: true; url: string } | { success: false; error: string };

const GENERIC_ERROR = "Could not start the payment. Try again in a moment.";

const slugSchema = z.string().trim().min(1).max(64);

async function returnUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}/api/plan-orders/return`;
}

/** Start a PayNow order for the signed-in vendor and return the pay page. */
export async function startPlanOrderAction(
  planSlug: string,
): Promise<PlanOrderActionResult> {
  if (!planOrdersEnabled()) return { success: false, error: GENERIC_ERROR };
  const slug = slugSchema.safeParse(planSlug);
  if (!slug.success) return { success: false, error: GENERIC_ERROR };
  try {
    const { user } = await loadVendorContext();
    if (!user) return { success: false, error: "Please sign in first." };
    const result = await startPlanOrder({
      vendorId: user.id,
      planSlug: slug.data,
      returnUrl: await returnUrl(),
    });
    return result.ok
      ? { success: true, url: result.url }
      : { success: false, error: result.error };
  } catch (err) {
    console.error("startPlanOrderAction failed", err);
    return { success: false, error: GENERIC_ERROR };
  }
}
