import { z } from "zod";
import { buildPlanRenewalReminder } from "@/lib/email/plan-renewal-reminder";
import { emailConfigured, sendEmail } from "@/lib/email/resend";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { coveredByOtherPlan } from "@/lib/plan-orders/grant";
import { RENEW_WINDOW_DAYS, renewalState } from "@/lib/plan-orders/renewal";
import { orderAmountCents } from "@/lib/plan-orders/service";
import { periodStartSupported } from "@/lib/plan-orders/store";
import { loadPlanCatalog, type Plan } from "@/lib/pricing/catalog";
import { planLabel } from "@/lib/pricing/format";
import { founderPricingFor } from "./founder-pricing";
import {
  claimRenewalReminder,
  loadRenewalsDue,
  releaseRenewalReminder,
  type RenewalDue,
} from "./renewal-reminder-store";
import { loadVendorSubscriptions, type SubscriptionRow } from "./store";

const DAY_MS = 86_400_000;

export interface RenewalReminderSummary {
  due: number;
  sent: number;
  failed: number;
  skipped?: "email_not_configured" | "not_migrated";
}

/** The dashboard vendors order plans from, or null while they cannot. */
async function orderPage(): Promise<string | null> {
  if (!planOrdersEnabled()) return null;
  const origin = z
    .string()
    .url()
    .safeParse(process.env.PLAN_ORDERS_RETURN_ORIGIN);
  if (!origin.success || !(await periodStartSupported())) return null;
  return `${new URL(origin.data).origin}/dashboard`;
}

/** Whether the server would accept an order for this plan from this vendor,
 *  by the rules the dashboard and the order action apply. */
function canOrder(
  plan: Plan,
  subs: SubscriptionRow[],
  catalog: Plan[],
  nowMs: number,
): boolean {
  if (coveredByOtherPlan(subs, plan, catalog, nowMs)) return false;
  // Only a founder price the vendor already holds matters for a renewal.
  const founder = founderPricingFor(plan, false, subs) !== null;
  return orderAmountCents(plan, "month", founder) !== null;
}

async function remind(
  due: RenewalDue,
  context: { catalog: Plan[]; page: string | null; nowMs: number },
  summary: RenewalReminderSummary,
): Promise<void> {
  const { catalog, page, nowMs } = context;
  const subs = await loadVendorSubscriptions(due.vendorId);
  // "due" is exactly when an order is accepted, so the email never promises a
  // renewal early, and paused or changing plans drop out.
  if (renewalState(subs, due.planSlug, nowMs).kind !== "due") return;
  summary.due += 1;
  if (!(await claimRenewalReminder(due.subscriptionId, due.periodEnd))) return;
  const plan = catalog.find((p) => p.slug === due.planSlug);
  try {
    await sendEmail({
      to: due.email,
      ...buildPlanRenewalReminder({
        planName: planLabel(due.planSlug),
        endsAtIso: due.periodEnd,
        renewUrl: plan && canOrder(plan, subs, catalog, nowMs) ? page : null,
      }),
    });
    summary.sent += 1;
  } catch (err) {
    await releaseRenewalReminder(due.subscriptionId, due.periodEnd).catch((e) =>
      console.error("renewal reminder: release failed", e),
    );
    throw err;
  }
}

/** Emails vendors once per paid period, on the first run after the renewal
 *  window opens. The period end is claimed before sending so runs cannot
 *  double send; a failed send releases it so the next run retries. */
export async function runRenewalReminders(
  nowMs: number = Date.now(),
): Promise<RenewalReminderSummary> {
  const summary: RenewalReminderSummary = { due: 0, sent: 0, failed: 0 };
  if (!emailConfigured()) {
    return { ...summary, skipped: "email_not_configured" };
  }
  // The window opens at Singapore midnight, up to a day before 7 days out.
  const due = await loadRenewalsDue(
    new Date(nowMs),
    new Date(nowMs + (RENEW_WINDOW_DAYS + 1) * DAY_MS),
  );
  if (due === null) {
    console.warn("renewal reminders skipped: migration 0060 is not applied");
    return { ...summary, skipped: "not_migrated" };
  }
  if (due.length === 0) return summary;
  const context = {
    catalog: await loadPlanCatalog(),
    page: await orderPage(),
    nowMs,
  };
  for (const d of due) {
    try {
      await remind(d, context, summary);
    } catch (err) {
      summary.failed += 1;
      console.error("renewal reminder failed", err);
    }
  }
  return summary;
}
