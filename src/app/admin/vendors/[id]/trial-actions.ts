"use server";
import { z } from "zod";
import { requireMerqoTeam } from "@/lib/team";
import { runAdminAction } from "@/lib/admin-runner";
import type { ActionResult } from "@merqo/ui/kit-api";
import { findVendorId } from "@/lib/entitlements/store";
import {
  isTrialLive,
  normalizeEmail,
  normalizePaynowUen,
} from "@/lib/entitlements/trial";
import {
  loadVendorTrial,
  overrideTrial,
  setTrialUen,
  type TrialRow,
} from "@/lib/entitlements/trial-store";
import { checkFirstOrderAndStart } from "@/lib/entitlements/trial-start";
import { afterCommit, refresh, writeFailure } from "./subscription-follow-ups";

const NO_ACCOUNT = "That vendor has no merqo account yet.";
const BAD_UEN = "Enter 8 to 12 letters or digits.";
const SHORT_REASON = "Give a reason of at least 3 characters.";
const ALREADY_RUNNING = "A trial is already running, so nothing changed.";
const MAY_HAVE_STARTED =
  "The trial may have started. Check the trial before overriding again.";

const emailSchema = z.string().trim().toLowerCase().email();
const uenSchema = z
  .string()
  .transform((v) => normalizePaynowUen(v) ?? "")
  .pipe(z.string().regex(/^[A-Z0-9]{8,12}$/));

const checkSchema = z.object({
  email: emailSchema,
  paynowUen: uenSchema.optional(),
});
const uenActionSchema = z.object({ email: emailSchema, paynowUen: uenSchema });
const overrideSchema = z.object({
  email: emailSchema,
  reason: z.string().trim().min(3).max(500),
  paynowUen: uenSchema.optional(),
});

function vendorPath(vendorId: string): string {
  return `/admin/vendors/${vendorId}`;
}

/** Look up the vendor's first qkit order now and start the trial from it. */
export async function checkFirstOrderAction(
  input: z.input<typeof checkSchema>,
): Promise<ActionResult<{ message: string }>> {
  await requireMerqoTeam();
  const parsed = checkSchema.safeParse(input);
  if (!parsed.success) {
    const badUen = parsed.error.issues.every((i) => i.path[0] === "paynowUen");
    return {
      success: false,
      error: badUen ? BAD_UEN : "Enter a valid email.",
    };
  }
  const { email, paynowUen } = parsed.data;
  let vendorId: string | null;
  try {
    vendorId = await findVendorId(email);
  } catch (err) {
    return writeFailure("checkFirstOrderAction", err);
  }
  if (!vendorId) return { success: false, error: NO_ACCOUNT };
  const vendor = { id: vendorId, email };
  return runAdminAction<{ message: string }>(
    "merqo.trial.check-first-order",
    { targetId: vendor.id, detail: { email } },
    async () => {
      let result: Awaited<ReturnType<typeof checkFirstOrderAndStart>>;
      try {
        result = await checkFirstOrderAndStart(vendor, paynowUen ?? null);
      } catch (err) {
        return writeFailure("checkFirstOrderAction", err);
      }
      refresh(vendorPath(vendor.id));
      if (result.kind === "unavailable") {
        return {
          success: false,
          error: "QKit did not report a first order date. Try again later.",
        };
      }
      if (result.kind === "no_order") {
        return { success: true, message: "No first order yet." };
      }
      if (result.status === "ineligible") {
        return {
          success: false,
          error: "This vendor has had a paid plan, so no trial applies.",
        };
      }
      return {
        success: true,
        message:
          result.status === "blocked"
            ? "A trial was already used for this email or PayNow/UEN."
            : "Trial recorded.",
      };
    },
  );
}

/** The trial's status if a write that threw is known to have saved the number.
 *  A number that was already there proves nothing unless the re-check has
 *  since blocked the trial. */
async function savedUenStatus(
  vendorId: string,
  uen: string,
  before: TrialRow | null,
): Promise<string | null> {
  try {
    const after = await loadVendorTrial(vendorId);
    if (after?.paynowUen !== uen) return null;
    const newlyBlocked =
      before?.status === "active" && after.status === "blocked";
    return before?.paynowUen !== uen || newlyBlocked ? after.status : null;
  } catch (err) {
    console.error("setTrialUenAction: could not read the trial back", err);
    return null;
  }
}

/** Save the vendor's PayNow/UEN and re-run the match against other trials. */
export async function setTrialUenAction(
  input: z.input<typeof uenActionSchema>,
): Promise<ActionResult<{ message: string }>> {
  await requireMerqoTeam();
  const parsed = uenActionSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: BAD_UEN };
  const { email, paynowUen } = parsed.data;
  let vendorId: string | null;
  let before: TrialRow | null = null;
  try {
    vendorId = await findVendorId(email);
    if (vendorId) before = await loadVendorTrial(vendorId);
  } catch (err) {
    return writeFailure("setTrialUenAction", err);
  }
  if (!vendorId) return { success: false, error: NO_ACCOUNT };
  const vendor = { id: vendorId, email };
  return runAdminAction<{ message: string }>(
    "merqo.trial.set-uen",
    { targetId: vendor.id, detail: { email } },
    async () => {
      let status: string | null;
      try {
        status = await setTrialUen(vendor.id, paynowUen);
        if (status === null) {
          return {
            success: false,
            error:
              "No trial yet. Use Check first order with the UEN filled in.",
          };
        }
      } catch (err) {
        status = await savedUenStatus(vendor.id, paynowUen, before);
        if (status === null) {
          // The write may still have blocked the trial, and a sync only
          // re-sends what the records say.
          await afterCommit(vendor);
          return writeFailure("setTrialUenAction", err);
        }
        console.error("setTrialUenAction: saved despite an error", err);
      }
      if (status === "blocked") await afterCommit(vendor);
      else refresh(vendorPath(vendor.id));
      if (status !== "blocked") {
        return { success: true, message: "PayNow/UEN saved." };
      }
      // The store also answers "blocked" for a trial it did not just block.
      return {
        success: true,
        message:
          before?.status === "blocked"
            ? "PayNow/UEN saved. The trial stays blocked."
            : "Another trial already used their email, PayNow/UEN or PayNow mobile, so this trial is blocked.",
      };
    },
  );
}

/** An override that threw may still have committed, so staff are told to try
 *  again only when a re-read shows nothing changed. Null means the new trial is
 *  saved. */
async function failedOverride(
  err: unknown,
  vendor: { id: string; email: string },
  before: TrialRow | null,
  reason: string,
): Promise<{ success: false; error: string } | null> {
  try {
    const after = await loadVendorTrial(vendor.id);
    const restarted = after?.startedAt !== before?.startedAt;
    const ours = after?.overrideReason === reason;
    if (after?.status === "overridden" && restarted && ours) {
      console.error("overrideTrialAction: saved despite an error", err);
      return null;
    }
    if (!restarted && after?.status === before?.status) {
      return writeFailure("overrideTrialAction", err);
    }
    console.error("overrideTrialAction failed, trial state unexpected", err);
  } catch (readErr) {
    console.error("overrideTrialAction failed", err);
    console.error("overrideTrialAction: could not read the trial", readErr);
  }
  await afterCommit(vendor);
  return { success: false, error: MAY_HAVE_STARTED };
}

/** Start a fresh 30 days now, whatever the abuse check said. */
export async function overrideTrialAction(
  input: z.input<typeof overrideSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = overrideSchema.safeParse(input);
  if (!parsed.success) {
    const badUen = parsed.error.issues.every((i) => i.path[0] === "paynowUen");
    return { success: false, error: badUen ? BAD_UEN : SHORT_REASON };
  }
  const { email, reason, paynowUen } = parsed.data;
  let vendorId: string | null;
  let before: TrialRow | null = null;
  try {
    vendorId = await findVendorId(email);
    if (vendorId) before = await loadVendorTrial(vendorId);
  } catch (err) {
    return writeFailure("overrideTrialAction", err);
  }
  if (!vendorId) return { success: false, error: NO_ACCOUNT };
  const vendor = { id: vendorId, email };
  // The store answers a running "overridden" trial as it answers a new one.
  if (before && isTrialLive(before, Date.now())) {
    refresh(vendorPath(vendor.id));
    return { success: false, error: ALREADY_RUNNING };
  }
  return runAdminAction(
    "merqo.trial.override",
    { targetId: vendor.id, reason, detail: { email } },
    async (context) => {
      try {
        const status = await overrideTrial({
          vendorId: vendor.id,
          emailNormalized: normalizeEmail(email),
          adminId: context.actorId,
          // The capability is high risk, so the runner has required a reason.
          reason: context.reason as string,
          paynowUen: paynowUen ?? null,
        });
        // The store returns "active" only when it left a running trial alone.
        if (status === "active") {
          refresh(vendorPath(vendor.id));
          return { success: false, error: ALREADY_RUNNING };
        }
      } catch (err) {
        const failure = await failedOverride(
          err,
          vendor,
          before,
          context.reason as string,
        );
        if (failure) return failure;
      }
      await afterCommit(vendor);
      return { success: true };
    },
  );
}
