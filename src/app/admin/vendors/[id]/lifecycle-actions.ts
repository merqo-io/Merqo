"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireMerqoTeam } from "@/lib/team";
import { runAdminAction } from "@/lib/admin-runner";
import type { ActionResult } from "@merqo/ui/kit-api";
import { loadPlanCatalog, type Plan } from "@/lib/pricing/catalog";
import {
  PauseError,
  endPause,
  findVendorId,
  loadVendorSubscriptions,
  pauseSubscription,
  setScheduledPlan,
  upgradeSubscription,
  type SubscriptionRow,
} from "@/lib/entitlements/store";
import { syncVendorEntitlements } from "@/lib/entitlements/push";
import {
  MAX_PAUSE_DAYS,
  quotePlanChange,
  subscriptionPhase,
} from "@/lib/entitlements/lifecycle";

const DAY_MS = 86_400_000;
const GENERIC_ERROR = "Could not save that. Try again.";
const NO_ACCOUNT = "That vendor has no Merqo account yet.";

const emailSchema = z.string().trim().toLowerCase().email();
const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)));
const uuidSchema = z.string().uuid();

const pauseSchema = z.object({
  email: emailSchema,
  subscriptionId: uuidSchema,
  startsOn: dateSchema,
  endsOn: dateSchema,
  reason: z.string().optional(),
});
// The dialog allows a longer reason than a pause row is meant to hold; the
// audit log keeps the whole of it.
const PAUSE_REASON_MAX = 200;

const endPauseSchema = z.object({ email: emailSchema, pauseId: uuidSchema });
const changePlanSchema = z.object({
  email: emailSchema,
  subscriptionId: uuidSchema,
  planSlug: z.string().min(1),
});
const clearSchema = z.object({
  email: emailSchema,
  subscriptionId: uuidSchema,
});

const PAUSE_MESSAGES: Record<PauseError["kind"], string> = {
  cap: "That would pass 92 paused days in a year.",
  overlap: "That overlaps another pause.",
  past: "A pause cannot start in the past.",
  inactive: "That subscription is already closed.",
  late: "A pause cannot start after the paid period ends.",
  ended: "That pause has already ended.",
};

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

// Both run after the write has committed, so a failure here must not be
// reported or audited as a failed action.
async function afterChange(vendor: {
  id: string;
  email: string;
}): Promise<void> {
  try {
    await syncVendorEntitlements(vendor);
  } catch (err) {
    console.error("lifecycle actions: entitlement sync failed", err);
  }
  refreshVendor(vendor.id);
}

function refreshVendor(vendorId: string): void {
  try {
    revalidatePath(`/admin/vendors/${vendorId}`);
    revalidatePath("/admin/vendors");
  } catch (err) {
    console.error("lifecycle actions: refresh failed", err);
  }
}

function writeFailure(
  action: string,
  err: unknown,
): { success: false; error: string } {
  if (err instanceof PauseError) {
    return { success: false, error: PAUSE_MESSAGES[err.kind] };
  }
  console.error(`${action} failed`, err);
  return { success: false, error: GENERIC_ERROR };
}

export async function pauseSubscriptionAction(
  input: z.input<typeof pauseSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = pauseSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Check the dates." };
  const data = parsed.data;
  const days =
    (Date.parse(`${data.endsOn}T00:00:00Z`) -
      Date.parse(`${data.startsOn}T00:00:00Z`)) /
    DAY_MS;
  if (days < 1) {
    return { success: false, error: "The pause must end after it starts." };
  }
  if (days > MAX_PAUSE_DAYS) {
    return { success: false, error: PAUSE_MESSAGES.cap };
  }
  let vendorId: string | null;
  try {
    vendorId = await findVendorId(data.email);
    if (!vendorId) return { success: false, error: NO_ACCOUNT };
    const owns = (await loadVendorSubscriptions(vendorId)).some(
      (s) => s.id === data.subscriptionId,
    );
    if (!owns) return { success: false, error: PAUSE_MESSAGES.inactive };
  } catch (err) {
    return writeFailure("pauseSubscriptionAction", err);
  }
  const vendor = { id: vendorId, email: data.email };
  return runAdminAction(
    "merqo.subscription.pause",
    {
      targetId: data.subscriptionId,
      reason: data.reason,
      detail: {
        email: data.email,
        subscription_id: data.subscriptionId,
        starts_on: data.startsOn,
        ends_on: data.endsOn,
        days,
      },
    },
    async ({ actorId, reason }) => {
      try {
        await pauseSubscription({
          subscriptionId: data.subscriptionId,
          startsOn: data.startsOn,
          endsOn: data.endsOn,
          reason: Array.from(reason ?? "")
            .slice(0, PAUSE_REASON_MAX)
            .join(""),
          createdBy: actorId,
        });
      } catch (err) {
        return writeFailure("pauseSubscriptionAction", err);
      }
      await afterChange(vendor);
      return { success: true };
    },
  );
}

export async function endPauseAction(
  input: z.input<typeof endPauseSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = endPauseSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick a pause." };
  const data = parsed.data;
  let vendorId: string | null;
  try {
    vendorId = await findVendorId(data.email);
    if (!vendorId) return { success: false, error: NO_ACCOUNT };
    const owns = (await loadVendorSubscriptions(vendorId)).some((s) =>
      s.pauses?.some((p) => p.id === data.pauseId),
    );
    if (!owns) return { success: false, error: PAUSE_MESSAGES.ended };
  } catch (err) {
    return writeFailure("endPauseAction", err);
  }
  const vendor = { id: vendorId, email: data.email };
  return runAdminAction(
    "merqo.subscription.end-pause",
    { targetId: data.pauseId, detail: { email: data.email } },
    async () => {
      try {
        await endPause(data.pauseId, utcToday());
      } catch (err) {
        return writeFailure("endPauseAction", err);
      }
      await afterChange(vendor);
      return { success: true };
    },
  );
}

function pauseStillOpen(sub: SubscriptionRow, nowMs: number): boolean {
  return (sub.pauses ?? []).some(
    (p) => Date.parse(`${p.endsOn}T00:00:00Z`) > nowMs,
  );
}

/** Why an upgrade cannot happen yet, or null. A subscription in grace owes its
 *  renewal first, so the pro-rata difference is never mixed into an overdue bill. */
function upgradeBlock(sub: SubscriptionRow, nowMs: number): string | null {
  if (pauseStillOpen(sub, nowMs)) {
    return "End the pause before upgrading this subscription.";
  }
  if (subscriptionPhase(sub, nowMs).kind === "grace") {
    return "Renew first, then change plan";
  }
  return null;
}

type PlanChange = {
  kind: "upgrade" | "downgrade";
  owedCents: number;
  effectiveOn: string;
};

function scheduleDowngrade(
  vendorId: string,
  email: string,
  sub: SubscriptionRow,
  planSlug: string,
): Promise<ActionResult<PlanChange>> {
  return runAdminAction<PlanChange>(
    "merqo.subscription.schedule-change",
    {
      targetId: sub.id,
      detail: { email, from: sub.planSlug, to: planSlug },
    },
    async () => {
      try {
        if (!(await setScheduledPlan(vendorId, sub.id, planSlug))) {
          return {
            success: false,
            error: "That subscription is already closed.",
          };
        }
      } catch (err) {
        return writeFailure("changePlanAction", err);
      }
      refreshVendor(vendorId);
      return {
        success: true,
        kind: "downgrade",
        owedCents: 0,
        effectiveOn: sub.currentPeriodEnd,
      };
    },
  );
}

function upgradeNow(
  vendor: { id: string; email: string },
  from: SubscriptionRow,
  plan: Plan,
  quote: { newPriceCents: number; owedCents: number; effectiveOn: string },
): Promise<ActionResult<PlanChange>> {
  return runAdminAction<PlanChange>(
    "merqo.subscription.upgrade",
    {
      targetId: from.id,
      detail: {
        email: vendor.email,
        from: from.planSlug,
        to: plan.slug,
        owed_cents: quote.owedCents,
        replaced: from.id,
      },
    },
    async () => {
      try {
        await upgradeSubscription({
          vendorId: vendor.id,
          from,
          plan,
          priceCents: quote.newPriceCents,
        });
      } catch (err) {
        return writeFailure("changePlanAction", err);
      }
      await afterChange(vendor);
      return {
        success: true,
        kind: "upgrade",
        owedCents: quote.owedCents,
        effectiveOn: quote.effectiveOn,
      };
    },
  );
}

export async function changePlanAction(
  input: z.input<typeof changePlanSchema>,
): Promise<ActionResult<PlanChange>> {
  await requireMerqoTeam();
  const parsed = changePlanSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick a plan." };
  const data = parsed.data;
  try {
    const vendorId = await findVendorId(data.email);
    if (!vendorId) return { success: false, error: NO_ACCOUNT };
    const sub = (await loadVendorSubscriptions(vendorId)).find(
      (s) => s.id === data.subscriptionId,
    );
    if (!sub || sub.status !== "active") {
      return { success: false, error: "That subscription is already closed." };
    }
    if (sub.source !== "admin_manual") {
      return {
        success: false,
        error: "Only manually collected subscriptions change plan here.",
      };
    }
    if (sub.founder) {
      return {
        success: false,
        error:
          "Founder subscriptions keep their plan. Use the grant form to change it.",
      };
    }
    if (data.planSlug === sub.planSlug) {
      return { success: false, error: "Pick a different plan." };
    }
    const plan = (await loadPlanCatalog()).find(
      (p) => p.slug === data.planSlug,
    );
    if (!plan || !plan.active || !["kit", "bundle"].includes(plan.kind)) {
      return { success: false, error: "That plan is not on sale." };
    }
    const nowMs = Date.now();
    const quote = quotePlanChange({
      interval: sub.interval,
      lockedPriceCents: sub.lockedPriceCents,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      newMonthlyCents: plan.monthlyCents,
      nowMs,
      pauses: sub.pauses,
    });
    if (quote.kind === "downgrade") {
      return await scheduleDowngrade(vendorId, data.email, sub, plan.slug);
    }
    const blocked = upgradeBlock(sub, nowMs);
    if (blocked) return { success: false, error: blocked };
    return await upgradeNow({ id: vendorId, email: data.email }, sub, plan, {
      ...quote,
      effectiveOn: new Date(nowMs).toISOString(),
    });
  } catch (err) {
    console.error("changePlanAction failed", err);
    return { success: false, error: GENERIC_ERROR };
  }
}

export async function clearScheduledPlanAction(
  input: z.input<typeof clearSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = clearSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick a subscription." };
  const data = parsed.data;
  let vendorId: string | null;
  try {
    vendorId = await findVendorId(data.email);
  } catch (err) {
    return writeFailure("clearScheduledPlanAction", err);
  }
  if (!vendorId) return { success: false, error: NO_ACCOUNT };
  const id = vendorId;
  return runAdminAction(
    "merqo.subscription.clear-schedule",
    { targetId: data.subscriptionId, detail: { email: data.email } },
    async () => {
      try {
        if (!(await setScheduledPlan(id, data.subscriptionId, null))) {
          return {
            success: false,
            error: "That subscription is already closed.",
          };
        }
      } catch (err) {
        return writeFailure("clearScheduledPlanAction", err);
      }
      refreshVendor(id);
      return { success: true };
    },
  );
}
