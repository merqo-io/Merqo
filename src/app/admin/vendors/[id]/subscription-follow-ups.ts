import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/admin";
import {
  FounderCapError,
  FounderClosedError,
  endSubscriptionNow,
  loadVendorEventPasses,
  loadVendorSubscriptions,
} from "@/lib/entitlements/store";
import { eventPassExists } from "@/lib/plan-orders/store";
import { syncVendorEntitlements } from "@/lib/entitlements/push";
import { closeRequest, getPendingRequest } from "@/lib/subscription-requests";

const GENERIC_ERROR = "Could not save that. Try again.";

/** What staff are told when a write or the lookup before it fails. */
export function writeFailure(
  action: string,
  err: unknown,
): { success: false; error: string } {
  if (err instanceof FounderCapError) {
    return { success: false, error: "All 20 founder slots are taken." };
  }
  if (err instanceof FounderClosedError) {
    return { success: false, error: "The founder offer has closed." };
  }
  console.error(`${action} failed`, err);
  return { success: false, error: GENERIC_ERROR };
}

const MINT_UNKNOWN =
  "The pass may have been created. Check the pass list before minting again.";
const PASS_UNKNOWN =
  "The pass may have changed. Check the pass list before trying again.";

/** An insert that threw may still have committed, and a second mint is a second
 *  pass. Null means the pass is saved. When that cannot be told, the kits are
 *  still synced: the sync re-sends what the records say, so it is safe either
 *  way. */
export async function failedMint(
  err: unknown,
  vendor: { id: string; email: string },
  passId: string,
): Promise<{ success: false; error: string } | null> {
  try {
    if (!(await eventPassExists(passId))) {
      return writeFailure("mintEventPassAction", err);
    }
  } catch (readErr) {
    console.error("mintEventPassAction failed", err);
    console.error("mintEventPassAction: could not read the pass", readErr);
    await afterCommit(vendor);
    return { success: false, error: MINT_UNKNOWN };
  }
  console.error("mintEventPassAction: saved despite an error", err);
  return null;
}

/** A write that threw may still have committed, so the pass is read back before
 *  staff are told anything. Null means the change is saved. Pass `resync` when
 *  the change alters what the kits hold. */
export async function failedPassWrite(
  action: string,
  err: unknown,
  {
    vendorId,
    passId,
    resync,
  }: {
    vendorId: string;
    passId: string;
    resync?: { id: string; email: string };
  },
  saved: (pass: { status: string; settledCents: number | null }) => boolean,
): Promise<{ success: false; error: string } | null> {
  try {
    const pass = (await loadVendorEventPasses(vendorId)).find(
      (p) => p.id === passId,
    );
    if (pass && saved(pass)) {
      console.error(`${action}: saved despite an error`, err);
      return null;
    }
    if (pass?.status === "active") return writeFailure(action, err);
    console.error(`${action} failed, pass state unexpected`, err);
  } catch (readErr) {
    console.error(`${action} failed`, err);
    console.error(`${action}: could not read the pass back`, readErr);
  }
  if (resync) await afterCommit(resync);
  else refresh(`/admin/vendors/${vendorId}`);
  return { success: false, error: PASS_UNKNOWN };
}

/** Mark the request this change answers as resolved, if it is still open. The
 *  change has committed by now, so a failure is only logged. */
export async function resolveRequest(
  adminId: string,
  vendor: { id: string; email: string },
  requestId: string | undefined,
  subscriptionId: string,
): Promise<void> {
  if (!requestId) return;
  try {
    if (!(await getPendingRequest(requestId, vendor.id))) return;
    if (await closeRequest(requestId, "resolved", adminId)) {
      await recordAudit(
        adminId,
        "merqo.subscription-request.resolve",
        requestId,
        {
          email: vendor.email,
          subscription_id: subscriptionId,
        },
      );
    }
  } catch (err) {
    console.error("subscription actions: request resolve failed", err);
  }
}

/** Close the vendor's other active subscriptions so a plan change replaces
 *  the old plan instead of stacking on it. Part of the grant rather than a
 *  staff click of its own, so these rows are written without a reason.
 *  "unconfirmed" means the list could not be read, so there may be no old plan
 *  at all. The ids are logged in case the audit row cannot be saved. */
export async function cancelSuperseded(
  adminId: string,
  vendorId: string,
  email: string,
  keepId: string,
): Promise<"closed" | "left_open" | "unconfirmed"> {
  const ids = { vendorId, subscriptionId: keepId };
  let subs: Awaited<ReturnType<typeof loadVendorSubscriptions>>;
  try {
    subs = await loadVendorSubscriptions(vendorId);
  } catch (err) {
    console.error("cancelSuperseded: could not read old plans", ids, err);
    return "unconfirmed";
  }
  try {
    for (const sub of subs) {
      if (sub.id === keepId || sub.status !== "active") continue;
      if (await endSubscriptionNow(vendorId, sub.id)) {
        await recordAudit(adminId, "merqo.subscription.cancel", sub.id, {
          email,
          replaced_by: keepId,
        });
      }
    }
  } catch (err) {
    console.error("cancelSuperseded: old plan not closed", ids, err);
    return "left_open";
  }
  return "closed";
}

// What staff are told, and the audit detail, when the old plan may still be open.
export const OLD_PLAN_PROBLEMS = {
  left_open: {
    warning:
      "Plan saved, but the old plan was not cancelled. Cancel it from the list.",
    detail: { old_plan_still_open: true },
  },
  unconfirmed: {
    warning:
      "Plan saved, but we could not confirm whether an old plan is still open. Check the list and cancel it if so.",
    detail: { old_plan_unconfirmed: true },
  },
};

export function refresh(...paths: string[]): void {
  try {
    for (const path of paths) revalidatePath(path);
  } catch (err) {
    console.error("subscription actions: refresh failed", err);
  }
}

// Both run after the write has committed, so a failure here must not be
// reported or audited as a failed action.
export async function afterCommit(vendor: {
  id: string;
  email: string;
}): Promise<void> {
  try {
    await syncVendorEntitlements(vendor);
  } catch (err) {
    console.error("subscription actions: entitlement sync failed", err);
  }
  refresh(`/admin/vendors/${vendor.id}`, "/admin/vendors", "/admin/requests");
}
