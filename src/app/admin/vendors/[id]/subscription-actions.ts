"use server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { startOfSgDay } from "@merqo/ui";
import { requireMerqoTeam } from "@/lib/team";
import { recordAudit } from "@/lib/admin";
import { runAdminAction } from "@/lib/admin-runner";
import type { ActionResult } from "@merqo/ui/kit-api";
import { loadPlanCatalog, type Plan } from "@/lib/pricing/catalog";
import {
  cancelEventPass,
  cancelSubscription,
  endSubscriptionNow,
  findVendorId,
  grantSubscription,
  loadVendorEventPasses,
  loadVendorSubscriptions,
  mintEventPass,
  settleEventPass,
} from "@/lib/entitlements/store";
import { eventPassTopUpCents } from "@/lib/pricing/calc";
import { orderAmountCents } from "@/lib/plan-orders/service";
import { loadFounderPricing } from "@/lib/entitlements/founder-pricing";
import { syncVendorEntitlements } from "@/lib/entitlements/push";
import {
  afterCommit,
  cancelSuperseded,
  OLD_PLAN_PROBLEMS,
  failedMint,
  failedPassWrite,
  refresh,
  resolveRequest,
  writeFailure,
} from "./subscription-follow-ups";

const DAY_MS = 86_400_000;

const emailSchema = z.string().trim().toLowerCase().email();
const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)));
const uuidSchema = z.string().uuid();

const grantSchema = z.object({
  email: emailSchema,
  planSlug: z.string().min(1),
  interval: z.enum(["month", "year"]),
  periodStart: dateSchema,
  renewalAnchor: dateSchema,
  founder: z.boolean().optional(),
  replaceCurrent: z.boolean().default(true),
  requestId: uuidSchema.optional(),
});

const refundSchema = z.object({
  email: emailSchema,
  subscriptionId: uuidSchema,
  reason: z.string().optional(),
});

const cancelSchema = z.object({
  email: emailSchema,
  subscriptionId: uuidSchema,
  requestId: uuidSchema.optional(),
  reason: z.string().optional(),
});

const mintSchema = z.object({
  email: emailSchema,
  startsAt: dateSchema,
  prepaidCents: z.number().int().min(0).optional(),
});

const passSchema = z.object({
  email: emailSchema,
  passId: uuidSchema,
  reason: z.string().optional(),
});
const repushSchema = z.object({ email: emailSchema });

function isSellable(plan: Plan): boolean {
  return plan.active && ["kit", "bundle"].includes(plan.kind);
}

/** Renewing a subscription that has a downgrade scheduled grants the
 *  scheduled plan instead, as long as it is still on sale. A failed lookup
 *  falls back to the requested plan so a renewal is never blocked by it. */
async function effectivePlan(
  vendorId: string,
  requested: Plan,
  catalog: Plan[],
): Promise<Plan> {
  const existing = await loadVendorSubscriptions(vendorId).catch(() => []);
  const scheduled = existing.find(
    (s) =>
      s.status === "active" &&
      s.planSlug === requested.slug &&
      s.scheduledPlanSlug,
  )?.scheduledPlanSlug;
  const due = scheduled ? catalog.find((p) => p.slug === scheduled) : null;
  return due && isSellable(due) ? due : requested;
}

function utcDay(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** Price and founder flag for a grant, decided here and never taken from the
 *  form; `founder` can only opt out, or opt in where founder pricing applies. */
async function quoteGrant(
  vendorId: string,
  plan: Plan,
  data: { interval: "month" | "year"; founder?: boolean },
): Promise<{ founder: boolean; priceCents: number } | { error: string }> {
  const pricing = await loadFounderPricing(vendorId, plan);
  const founder = data.founder ?? pricing !== null;
  if (founder && pricing === null) {
    return {
      error: "Founder pricing is not available for this vendor and plan.",
    };
  }
  const priceCents = orderAmountCents(plan, data.interval, founder);
  if (priceCents === null) return { error: "That plan is not on sale." };
  return { founder, priceCents };
}

/** `warning` marks a grant that was saved but may have left the old plan open.
 *  It is a success, so nobody grants a second time. */
export async function grantSubscriptionAction(
  input: z.input<typeof grantSchema>,
): Promise<ActionResult<{ warning?: string }>> {
  await requireMerqoTeam();
  const parsed = grantSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Check the plan, price and dates." };
  }
  const data = parsed.data;
  let vendorId: string | null;
  let plan: Plan;
  let applied: boolean;
  let quote: { founder: boolean; priceCents: number };
  try {
    const catalog = await loadPlanCatalog();
    const requested = catalog.find((p) => p.slug === data.planSlug);
    if (!requested || !isSellable(requested)) {
      return { success: false, error: "That plan is not on sale." };
    }
    vendorId = await findVendorId(data.email);
    if (!vendorId) {
      return {
        success: false,
        error:
          "That vendor has no Merqo account yet. Ask them to sign in once.",
      };
    }
    plan = await effectivePlan(vendorId, requested, catalog);
    applied = plan !== requested;
    const quoted = await quoteGrant(vendorId, plan, data);
    if ("error" in quoted) return { success: false, error: quoted.error };
    quote = quoted;
  } catch (err) {
    return writeFailure("grantSubscriptionAction", err);
  }
  const vendor = { id: vendorId, email: data.email };
  const { founder, priceCents } = quote;
  // The subscription has no id until it is saved, so the row targets the vendor.
  return runAdminAction<{ warning?: string }>(
    "merqo.subscription.grant",
    {
      targetId: vendor.id,
      detail: {
        email: data.email,
        plan: plan.slug,
        interval: data.interval,
        price_cents: priceCents,
        starts_on: data.periodStart,
        founder,
        scheduled_change_applied: applied,
      },
    },
    async ({ actorId }) => {
      let subscriptionId: string;
      try {
        subscriptionId = await grantSubscription({
          vendorId: vendor.id,
          plan,
          interval: data.interval,
          priceCents,
          periodStart: utcDay(data.periodStart),
          renewalAnchor: utcDay(data.renewalAnchor),
          founder,
          clearFounder: !founder,
        });
      } catch (err) {
        return writeFailure("grantSubscriptionAction", err);
      }
      let problem:
        (typeof OLD_PLAN_PROBLEMS)["left_open" | "unconfirmed"] | null = null;
      if (data.replaceCurrent || applied) {
        const outcome = await cancelSuperseded(
          actorId,
          vendor.id,
          data.email,
          subscriptionId,
        );
        if (outcome !== "closed") {
          problem = OLD_PLAN_PROBLEMS[outcome];
          // The runner's detail is fixed before the write, so this needs a row
          // of its own.
          await recordAudit(actorId, "merqo.subscription.grant", vendor.id, {
            email: data.email,
            subscription_id: subscriptionId,
            ...problem.detail,
          });
        }
      }
      await resolveRequest(actorId, vendor, data.requestId, subscriptionId);
      await afterCommit(vendor);
      return problem
        ? { success: true, warning: problem.warning }
        : { success: true };
    },
  );
}

const ALREADY_CLOSED = "That subscription is already closed.";

/** The vendor, once their account is known to hold this open subscription. */
async function findOpenSubscription(
  email: string,
  subscriptionId: string,
): Promise<{ id: string; email: string } | null> {
  const vendorId = await findVendorId(email);
  if (!vendorId) return null;
  const owns = (await loadVendorSubscriptions(vendorId)).some(
    (s) => s.id === subscriptionId && s.status === "active",
  );
  return owns ? { id: vendorId, email } : null;
}

export async function cancelSubscriptionAction(
  input: z.input<typeof cancelSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick a subscription." };
  const data = parsed.data;
  let vendor: { id: string; email: string } | null;
  try {
    vendor = await findOpenSubscription(data.email, data.subscriptionId);
  } catch (err) {
    return writeFailure("cancelSubscriptionAction", err);
  }
  if (!vendor) return { success: false, error: ALREADY_CLOSED };
  const owner = vendor;
  return runAdminAction(
    "merqo.subscription.cancel",
    {
      targetId: data.subscriptionId,
      reason: data.reason,
      detail: { email: data.email },
    },
    async ({ actorId }) => {
      try {
        if (!(await cancelSubscription(owner.id, data.subscriptionId))) {
          return { success: false, error: ALREADY_CLOSED };
        }
      } catch (err) {
        return writeFailure("cancelSubscriptionAction", err);
      }
      await resolveRequest(actorId, owner, data.requestId, data.subscriptionId);
      await afterCommit(owner);
      return { success: true };
    },
  );
}

/** Records a refund the owner paid by hand (Merqo moves no money) and ends
 *  the plan at once, unlike cancel which runs to the end of the paid period. */
export async function refundEndSubscriptionAction(
  input: z.input<typeof refundSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = refundSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick a subscription." };
  const data = parsed.data;
  let vendor: { id: string; email: string } | null;
  try {
    vendor = await findOpenSubscription(data.email, data.subscriptionId);
  } catch (err) {
    return writeFailure("refundEndSubscriptionAction", err);
  }
  if (!vendor) return { success: false, error: ALREADY_CLOSED };
  const owner = vendor;
  return runAdminAction(
    "merqo.subscription.refund-end",
    {
      targetId: data.subscriptionId,
      reason: data.reason,
      detail: { email: data.email },
    },
    async () => {
      try {
        if (!(await endSubscriptionNow(owner.id, data.subscriptionId))) {
          return { success: false, error: ALREADY_CLOSED };
        }
      } catch (err) {
        return writeFailure("refundEndSubscriptionAction", err);
      }
      await afterCommit(owner);
      return { success: true };
    },
  );
}

export async function mintEventPassAction(
  input: z.input<typeof mintSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = mintSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick a start date." };
  const data = parsed.data;
  let terms: Plan["eventPass"] | undefined;
  let vendorId: string | null;
  try {
    terms = (await loadPlanCatalog()).find(
      (p) => p.kind === "event_pass" && p.active,
    )?.eventPass;
    if (!terms) {
      return { success: false, error: "Event passes are not on sale." };
    }
    vendorId = await findVendorId(data.email);
  } catch (err) {
    return writeFailure("mintEventPassAction", err);
  }
  if (!vendorId) {
    return {
      success: false,
      error: "That vendor has no Merqo account yet. Ask them to sign in once.",
    };
  }
  const vendor = { id: vendorId, email: data.email };
  const startsAt = startOfSgDay(data.startsAt);
  const endsAt = new Date(startsAt.getTime() + terms.durationDays * DAY_MS);
  const prepaidCents = data.prepaidCents ?? terms.priceCents;
  // Chosen here so the audit row, saved before the write, can name the pass.
  const passId = randomUUID();
  return runAdminAction(
    "merqo.event-pass.mint",
    {
      targetId: vendor.id,
      detail: {
        email: data.email,
        pass_id: passId,
        starts_at: startsAt.toISOString(),
        prepaid_cents: prepaidCents,
      },
    },
    async ({ actorId }) => {
      try {
        await mintEventPass({
          id: passId,
          vendorId: vendor.id,
          startsAt,
          endsAt,
          prepaidCents,
          createdBy: actorId,
        });
      } catch (err) {
        const failure = await failedMint(err, vendor, passId);
        if (failure) return failure;
      }
      await afterCommit(vendor);
      return { success: true };
    },
  );
}

const PASS_CLOSED = "That event pass is already closed.";

export async function cancelEventPassAction(
  input: z.input<typeof passSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = passSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick an event pass." };
  const data = parsed.data;
  let vendorId: string | null;
  try {
    vendorId = await findVendorId(data.email);
    if (vendorId) {
      const open = (await loadVendorEventPasses(vendorId)).some(
        (p) => p.id === data.passId && p.status === "active",
      );
      if (!open) vendorId = null;
    }
  } catch (err) {
    return writeFailure("cancelEventPassAction", err);
  }
  if (!vendorId) return { success: false, error: PASS_CLOSED };
  const vendor = { id: vendorId, email: data.email };
  return runAdminAction(
    "merqo.event-pass.cancel",
    {
      targetId: data.passId,
      reason: data.reason,
      detail: { email: data.email },
    },
    async () => {
      try {
        if (!(await cancelEventPass(vendor.id, data.passId))) {
          return { success: false, error: PASS_CLOSED };
        }
      } catch (err) {
        const failure = await failedPassWrite(
          "cancelEventPassAction",
          err,
          { vendorId: vendor.id, passId: data.passId, resync: vendor },
          (p) => p.status === "cancelled",
        );
        if (failure) return failure;
      }
      await afterCommit(vendor);
      return { success: true };
    },
  );
}

/** Record the offline top-up for an ended pass. The amount is worked out here
 *  from the stored pass and the plan price, never taken from the client, so the
 *  stored figure can't be forged. */
export async function settleEventPassAction(
  input: z.input<typeof passSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = passSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick an event pass." };
  const data = parsed.data;
  let vendorId: string;
  let cents: number;
  try {
    const terms = (await loadPlanCatalog()).find(
      (p) => p.kind === "event_pass" && p.active,
    )?.eventPass;
    if (!terms) {
      return { success: false, error: "Event passes are not on sale." };
    }
    const found = await findVendorId(data.email);
    if (!found) {
      return { success: false, error: "That vendor has no Merqo account yet." };
    }
    vendorId = found;
    const pass = (await loadVendorEventPasses(vendorId)).find(
      (p) => p.id === data.passId,
    );
    if (!pass) return { success: false, error: "Pick an event pass." };
    if (pass.status !== "active") {
      return { success: false, error: PASS_CLOSED };
    }
    if (Date.parse(pass.endsAt) > Date.now()) {
      return { success: false, error: "That event pass hasn't ended yet." };
    }
    cents = eventPassTopUpCents(terms, pass.prepaidCents);
  } catch (err) {
    return writeFailure("settleEventPassAction", err);
  }
  return runAdminAction(
    "merqo.event-pass.settle",
    {
      targetId: data.passId,
      reason: data.reason,
      detail: { email: data.email, settled_cents: cents },
    },
    async ({ actorId }) => {
      try {
        const settled = await settleEventPass({
          vendorId,
          passId: data.passId,
          cents,
          settledBy: actorId,
        });
        if (!settled) return { success: false, error: PASS_CLOSED };
      } catch (err) {
        const failure = await failedPassWrite(
          "settleEventPassAction",
          err,
          { vendorId, passId: data.passId },
          (p) => p.status === "settled" && p.settledCents === cents,
        );
        if (failure) return failure;
      }
      refresh(`/admin/vendors/${vendorId}`);
      return { success: true };
    },
  );
}

/** Re-send the vendor's current entitlement to every live kit. */
export async function repushEntitlementsAction(
  input: z.input<typeof repushSchema>,
): Promise<ActionResult<{ pushed: number; failed: number }>> {
  await requireMerqoTeam();
  const parsed = repushSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Enter a valid email." };
  const { email } = parsed.data;
  let vendorId: string | null;
  try {
    vendorId = await findVendorId(email);
  } catch (err) {
    return writeFailure("repushEntitlementsAction", err);
  }
  if (!vendorId) {
    return { success: false, error: "That vendor has no Merqo account yet." };
  }
  const id = vendorId;
  return runAdminAction<{ pushed: number; failed: number }>(
    "merqo.entitlements.repush",
    { targetId: id, detail: { email } },
    async () => {
      let outcomes: Awaited<ReturnType<typeof syncVendorEntitlements>>;
      try {
        outcomes = await syncVendorEntitlements({ id, email });
      } catch (err) {
        return writeFailure("repushEntitlementsAction", err);
      }
      refresh(`/admin/vendors/${id}`);
      const pushed = outcomes.filter((o) => o.result.ok).length;
      return { success: true, pushed, failed: outcomes.length - pushed };
    },
  );
}
