"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@merqo/ui/kit-api";
import { requireMerqoTeam } from "@/lib/team";
import { recordAudit } from "@/lib/admin";
import { runAdminAction } from "@/lib/admin-runner";
import type { admin } from "@/lib/admin-manifest";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import {
  cancelOrder,
  confirmAndGrantOrder,
  isStuckGrant,
  reconcileOrder,
  rejectOrder,
} from "@/lib/plan-orders/service";
import { closeAsRefunded } from "@/lib/plan-orders/close";
import { getOrder } from "@/lib/plan-orders/store";

const GENERIC_ERROR = "Could not check that. Try again.";
const idSchema = z.object({ id: z.string().uuid() });
const reasonSchema = idSchema.extend({ reason: z.string().optional() });

/**
 * The runner fixes its row's detail before the write and keeps `outcome` for
 * itself, so what the service answered needs a row of its own. Best effort: a
 * lost row never changes what the service does.
 */
function noteResult(
  actorId: string,
  capability: keyof typeof admin.capabilities,
  id: string,
  detail: Record<string, string | null>,
): Promise<void> {
  return recordAudit(actorId, capability, id, detail);
}

// Reached once the service has answered, so a failed read must not turn that
// answer into a failure.
async function orderState(id: string) {
  const order = await getOrder(id).catch((err: unknown) => {
    console.error("plan order actions: read back failed", err);
    return null;
  });
  return {
    status: order?.status ?? null,
    grant_ref: order?.grantRef ?? null,
  };
}

// Never throws, for the same reason.
function refresh(): void {
  try {
    revalidatePath("/admin/plan-orders");
  } catch (err) {
    console.error("plan order actions: refresh failed", err);
  }
}

function failure(
  action: string,
  err: unknown,
  error = GENERIC_ERROR,
): ActionResult {
  console.error(`${action} failed`, err);
  return { success: false, error };
}

// A mismatch records no grant, so the log must not call it completed, though
// PayKit may already have confirmed the money and a grant may have run without
// being recorded. The page shows the order's problem, so staff still get a
// success.
const MISMATCH: ActionResult = {
  success: false,
  error: "PayKit disagrees with that order. Check the order.",
};

export async function checkPlanOrderAction(
  input: z.input<typeof idSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = idSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  const id = parsed.data.id;
  let mismatched = false;
  const result = await runAdminAction(
    "merqo.plan-order.check",
    { targetId: id },
    async ({ actorId }) => {
      try {
        const outcome = await reconcileOrder(id, {
          actor: { by: "admin", adminId: actorId },
        });
        await noteResult(actorId, "merqo.plan-order.check", id, {
          outcome,
          ...(await orderState(id)),
        });
        refresh();
        mismatched = outcome === "mismatch";
        return mismatched ? MISMATCH : { success: true };
      } catch (err) {
        return failure("checkPlanOrderAction", err);
      }
    },
  );
  return mismatched ? { success: true } : result;
}

const CONFIRM_REFUSALS: Record<string, string> = {
  not_confirmable: "Only an order the vendor marked as paid can be confirmed.",
  already_confirmed:
    "That payment is already confirmed. Use Check payment, or Retry grant once it is offered.",
  paykit_not_found: "PayKit has no record of that payment. Check the order.",
  closing:
    "This order is being closed as refunded. Use Close as refunded to finish.",
  cancelled:
    "The payment is confirmed in PayKit, but the order was cancelled, so no plan was started. Refund it or grant the plan by hand.",
};

export async function confirmPlanOrderAction(
  input: z.input<typeof idSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = idSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  const id = parsed.data.id;
  let mismatched = false;
  const result = await runAdminAction(
    "merqo.plan-order.confirm",
    { targetId: id },
    async ({ actorId }) => {
      const note = (detail: Record<string, string | null>) =>
        noteResult(actorId, "merqo.plan-order.confirm", id, detail);
      try {
        const outcome = await confirmAndGrantOrder(id, {
          actor: { by: "admin", adminId: actorId },
          // Written before the grant: the record of money confirmed has to
          // survive a crash or a failed grant.
          onConfirmed: () => note({ outcome: "confirmed_in_paykit" }),
        });
        if (outcome in CONFIRM_REFUSALS) {
          if (outcome === "paykit_not_found" || outcome === "cancelled") {
            await note({ outcome });
            refresh();
          }
          return { success: false, error: CONFIRM_REFUSALS[outcome] };
        }
        await note({ outcome, ...(await orderState(id)) });
        refresh();
        mismatched = outcome === "mismatch";
        return mismatched ? MISMATCH : { success: true };
      } catch (err) {
        return failure("confirmPlanOrderAction", err);
      }
    },
  );
  return mismatched ? { success: true } : result;
}

export async function retryPlanOrderGrantAction(
  input: z.input<typeof idSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = idSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  const id = parsed.data.id;
  try {
    const before = await getOrder(id);
    if (!before || !isStuckGrant(before)) {
      return {
        success: false,
        error: "That grant is still in progress. Try again in a few minutes.",
      };
    }
  } catch (err) {
    return failure("retryPlanOrderGrantAction", err);
  }
  return runAdminAction(
    "merqo.plan-order.retry-grant",
    { targetId: id },
    async ({ actorId }) => {
      try {
        const outcome = await reconcileOrder(id, {
          actor: { by: "admin", adminId: actorId },
        });
        await noteResult(actorId, "merqo.plan-order.retry-grant", id, {
          outcome,
          ...(await orderState(id)),
        });
        refresh();
        if (outcome === "granted") return { success: true };
        return {
          success: false,
          // The grant can have reached the vendor without being recorded.
          error:
            outcome === "mismatch"
              ? "No grant was recorded. Check the order, and check the vendor's plan before refunding."
              : "Nothing was granted. Check the order.",
        };
      } catch (err) {
        return failure("retryPlanOrderGrantAction", err);
      }
    },
  );
}

export async function cancelPlanOrderAction(
  input: z.input<typeof reasonSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = reasonSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  const { id, reason } = parsed.data;
  return runAdminAction(
    "merqo.plan-order.cancel",
    { targetId: id, reason },
    async () => {
      try {
        if (!(await cancelOrder(id))) {
          return {
            success: false,
            error: "That order can no longer be cancelled.",
          };
        }
        refresh();
        return { success: true };
      } catch (err) {
        return failure("cancelPlanOrderAction", err);
      }
    },
  );
}

const REJECT_REFUSALS = {
  not_rejectable: "Only an order the vendor marked as paid can be rejected.",
  confirmed: "PayKit shows that payment as confirmed. Use Check payment.",
  paid_after_cancel:
    "The order is cancelled, but PayKit now shows the payment as made. No plan was started and the vendor was not emailed. Check your bank app, then refund it or grant the plan by hand.",
};

export async function rejectPlanOrderAction(
  input: z.input<typeof reasonSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = reasonSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  const { id, reason } = parsed.data;
  return runAdminAction(
    "merqo.plan-order.reject",
    { targetId: id, reason },
    async ({ actorId }) => {
      try {
        const outcome = await rejectOrder(id);
        refresh();
        if (outcome === "rejected") return { success: true };
        await noteResult(actorId, "merqo.plan-order.reject", id, { outcome });
        return { success: false, error: REJECT_REFUSALS[outcome] };
      } catch (err) {
        return failure("rejectPlanOrderAction", err);
      }
    },
  );
}

const NOT_CLOSED =
  "The order is NOT closed and may still be granted. Use Close as refunded again now.";

const CLOSE_REFUSALS = {
  not_closable:
    "Only a confirmed order, or one paid with a PayKit mismatch, that was not granted can be closed as refunded.",
  in_progress: "That grant is still in progress. Try again in a few minutes.",
  delivered:
    "The vendor already has what this order paid for. Use Check payment or Retry grant instead.",
  unfinished:
    "The order is not closed yet, and it will not be granted. Use Close as refunded again to finish.",
};

export async function closeRefundedPlanOrderAction(
  input: z.input<typeof reasonSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = reasonSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  const { id, reason } = parsed.data;
  return runAdminAction(
    "merqo.plan-order.close-refunded",
    { targetId: id, reason },
    async ({ actorId }) => {
      try {
        const outcome = await closeAsRefunded(id, {
          by: "admin",
          adminId: actorId,
        });
        refresh();
        if (outcome === "closed") return { success: true };
        // Tells an order that will never be granted from one left as it was.
        await noteResult(actorId, "merqo.plan-order.close-refunded", id, {
          outcome,
        });
        return { success: false, error: CLOSE_REFUSALS[outcome] };
      } catch (err) {
        // Thrown before the closing marker was known to be on the order.
        return failure("closeRefundedPlanOrderAction", err, NOT_CLOSED);
      }
    },
  );
}
