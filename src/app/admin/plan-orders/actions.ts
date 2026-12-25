"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@merqo/ui/kit-api";
import { requireMerqoTeam } from "@/lib/team";
import { recordAudit } from "@/lib/admin";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import {
  cancelOrder,
  confirmAndGrantOrder,
  isStuckGrant,
  reconcileOrder,
} from "@/lib/plan-orders/service";
import { closeAsRefunded } from "@/lib/plan-orders/close";
import { getOrder } from "@/lib/plan-orders/store";

const GENERIC_ERROR = "Could not check that. Try again.";
const idSchema = z.object({ id: z.string().uuid() });

export async function checkPlanOrderAction(
  input: z.input<typeof idSchema>,
): Promise<ActionResult> {
  const { user } = await requireMerqoTeam();
  const parsed = idSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  try {
    const outcome = await reconcileOrder(parsed.data.id, {
      actor: { by: "admin", adminId: user.id },
    });
    const order = await getOrder(parsed.data.id);
    await recordAudit(user.id, "check_plan_order", parsed.data.id, {
      outcome,
      status: order?.status ?? null,
      grant_ref: order?.grantRef ?? null,
    });
    revalidatePath("/admin/plan-orders");
    return { success: true };
  } catch (err) {
    console.error("checkPlanOrderAction failed", err);
    return { success: false, error: GENERIC_ERROR };
  }
}

const CONFIRM_REFUSALS: Record<string, string> = {
  not_confirmable: "Only an order the vendor marked as paid can be confirmed.",
  already_confirmed:
    "That payment is already confirmed. Use Check payment, or Retry grant once it is offered.",
  paykit_not_found: "PayKit has no record of that payment. Check the order.",
  closing:
    "This order is being closed as refunded. Use Close as refunded to finish.",
};

export async function confirmPlanOrderAction(
  input: z.input<typeof idSchema>,
): Promise<ActionResult> {
  const { user } = await requireMerqoTeam();
  const parsed = idSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  const id = parsed.data.id;
  try {
    const outcome = await confirmAndGrantOrder(id, {
      actor: { by: "admin", adminId: user.id },
      onConfirmed: () =>
        recordAudit(user.id, "confirm_plan_order", id, {
          outcome: "confirmed_in_paykit",
        }),
    });
    if (outcome in CONFIRM_REFUSALS) {
      if (outcome === "paykit_not_found") {
        await recordAudit(user.id, "confirm_plan_order", id, { outcome });
      }
      return { success: false, error: CONFIRM_REFUSALS[outcome] };
    }
    const order = await getOrder(id);
    await recordAudit(user.id, "confirm_plan_order", id, {
      outcome,
      status: order?.status ?? null,
      grant_ref: order?.grantRef ?? null,
    });
    revalidatePath("/admin/plan-orders");
    return { success: true };
  } catch (err) {
    console.error("confirmPlanOrderAction failed", err);
    return { success: false, error: GENERIC_ERROR };
  }
}

export async function retryPlanOrderGrantAction(
  input: z.input<typeof idSchema>,
): Promise<ActionResult> {
  const { user } = await requireMerqoTeam();
  const parsed = idSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  try {
    const before = await getOrder(parsed.data.id);
    if (!before || !isStuckGrant(before)) {
      return {
        success: false,
        error: "That grant is still in progress. Try again in a few minutes.",
      };
    }
    const outcome = await reconcileOrder(parsed.data.id, {
      actor: { by: "admin", adminId: user.id },
    });
    const order = await getOrder(parsed.data.id);
    await recordAudit(user.id, "retry_plan_order_grant", parsed.data.id, {
      outcome,
      status: order?.status ?? null,
      grant_ref: order?.grantRef ?? null,
    });
    revalidatePath("/admin/plan-orders");
    return outcome === "granted"
      ? { success: true }
      : { success: false, error: "Nothing was granted. Check the order." };
  } catch (err) {
    console.error("retryPlanOrderGrantAction failed", err);
    return { success: false, error: GENERIC_ERROR };
  }
}

export async function cancelPlanOrderAction(
  input: z.input<typeof idSchema>,
): Promise<ActionResult> {
  const { user } = await requireMerqoTeam();
  const parsed = idSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  try {
    if (!(await cancelOrder(parsed.data.id))) {
      return {
        success: false,
        error: "That order can no longer be cancelled.",
      };
    }
    await recordAudit(user.id, "cancel_plan_order", parsed.data.id, {});
    revalidatePath("/admin/plan-orders");
    return { success: true };
  } catch (err) {
    console.error("cancelPlanOrderAction failed", err);
    return { success: false, error: GENERIC_ERROR };
  }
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
  input: z.input<typeof idSchema>,
): Promise<ActionResult> {
  const { user } = await requireMerqoTeam();
  const parsed = idSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  try {
    const outcome = await closeAsRefunded(parsed.data.id, {
      by: "admin",
      adminId: user.id,
    });
    if (outcome !== "closed") {
      revalidatePath("/admin/plan-orders");
      return { success: false, error: CLOSE_REFUSALS[outcome] };
    }
    await recordAudit(
      user.id,
      "close_plan_order_as_refunded",
      parsed.data.id,
      {},
    );
    revalidatePath("/admin/plan-orders");
    return { success: true };
  } catch (err) {
    console.error("closeRefundedPlanOrderAction failed", err);
    // Thrown before the closing marker was known to be on the order.
    return { success: false, error: NOT_CLOSED };
  }
}
