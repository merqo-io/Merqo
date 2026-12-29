import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/admin";
import {
  FounderCapError,
  FounderClosedError,
  endSubscriptionNow,
  loadVendorSubscriptions,
} from "@/lib/entitlements/store";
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
