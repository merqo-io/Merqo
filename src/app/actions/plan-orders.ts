"use server";

import { z } from "zod";
import { loadVendorContext } from "@/lib/vendor";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { startPlanOrder } from "@/lib/plan-orders/service";

export type PlanOrderActionResult =
  { success: true; url: string } | { success: false; error: string };

const GENERIC_ERROR = "Could not start the payment. Try again in a moment.";

const slugSchema = z.string().trim().min(1).max(64);

const intervalSchema = z.enum(["month", "year"]).default("month");

const originSchema = z.string().url();

/** The return page on the configured site origin; never derived from request
 *  headers, which a caller can influence. Null when unset or malformed. */
function returnUrl(): string | null {
  const parsed = originSchema.safeParse(process.env.PLAN_ORDERS_RETURN_ORIGIN);
  if (!parsed.success) return null;
  return `${new URL(parsed.data).origin}/api/plan-orders/return`;
}

/** Start a PayNow order for the signed-in vendor and return the pay page. */
export async function startPlanOrderAction(
  planSlug: string,
  interval?: string,
): Promise<PlanOrderActionResult> {
  if (!planOrdersEnabled()) return { success: false, error: GENERIC_ERROR };
  const slug = slugSchema.safeParse(planSlug);
  if (!slug.success) return { success: false, error: GENERIC_ERROR };
  const parsedInterval = intervalSchema.safeParse(interval);
  if (!parsedInterval.success) return { success: false, error: GENERIC_ERROR };
  const returnTo = returnUrl();
  if (!returnTo) {
    console.error("PLAN_ORDERS_RETURN_ORIGIN is not set to a valid URL");
    return { success: false, error: GENERIC_ERROR };
  }
  try {
    const { user } = await loadVendorContext();
    if (!user) return { success: false, error: "Please sign in first." };
    const result = await startPlanOrder({
      vendorId: user.id,
      planSlug: slug.data,
      interval: parsedInterval.data,
      returnUrl: returnTo,
    });
    return result.ok
      ? { success: true, url: result.url }
      : { success: false, error: result.error };
  } catch (err) {
    console.error("startPlanOrderAction failed", err);
    return { success: false, error: GENERIC_ERROR };
  }
}
