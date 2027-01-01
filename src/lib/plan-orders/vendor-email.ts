import { emailConfigured, sendEmail } from "@/lib/email/resend";
import {
  buildPaymentNotFound,
  buildPlanStarted,
} from "@/lib/email/plan-order-emails";
import { planOrdersOrigin } from "./site-origin";
import { vendorEmail, type PlanOrder } from "./store";

const BUILDERS = {
  started: buildPlanStarted,
  payment_not_found: buildPaymentNotFound,
};

/** Best effort: a lost email never undoes or fails what it reports. */
export async function emailVendor(
  order: PlanOrder,
  kind: keyof typeof BUILDERS,
): Promise<void> {
  try {
    if (!emailConfigured()) return;
    const to = await vendorEmail(order.vendorId);
    if (!to) return;
    const origin = planOrdersOrigin();
    const dashboardUrl = origin ? `${origin}/dashboard` : null;
    const mail = BUILDERS[kind]({ planSlug: order.planSlug, dashboardUrl });
    await sendEmail({ to, ...mail });
  } catch (err) {
    console.error("plan order email failed", order.id, kind, err);
  }
}
