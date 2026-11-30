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

export async function confirmPlanOrderAction(
  input: z.input<typeof idSchema>,
): Promise<ActionResult> {
  const { user } = await requireMerqoTeam();
  const parsed = idSchema.safeParse(input);
  if (!planOrdersEnabled() || !parsed.success) {
    return { success: false, error: GENERIC_ERROR };
  }
  try {
    const outcome = await confirmAndGrantOrder(parsed.data.id, {
      actor: { by: "admin", adminId: user.id },
    });
    if (outcome === "refused") {
      return {
        success: false,
        error: "Only an order the vendor marked as paid can be confirmed.",
      };
    }
    const order = await getOrder(parsed.data.id);
    await recordAudit(user.id, "confirm_plan_order", parsed.data.id, {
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
