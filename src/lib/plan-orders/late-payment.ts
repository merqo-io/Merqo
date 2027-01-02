import {
  lookupCheckout,
  unclaimCheckout,
  type PaykitLookup,
} from "@/lib/paykit/client";
import { getOrder, type PlanOrder } from "./store";
import { alertFounder } from "./grant";
import { CLOSED_AS_REFUNDED, PAID_AFTER_CANCEL } from "./problems";
import { flagCancelledOrder } from "./stuck-store";

async function flagPaid(order: PlanOrder): Promise<void> {
  if (await flagCancelledOrder(order.id, PAID_AFTER_CANCEL)) {
    await alertFounder(
      order.id,
      PAID_AFTER_CANCEL,
      `Plan order ${order.id}: ${PAID_AFTER_CANCEL}`,
    );
  }
}

/** A cancelled order's PayNow page stays payable, so a payment on one is flagged for an admin. It is never granted
 *  and its status never changes. True when PayKit shows a payment, even if flagging it failed. */
export async function flagIfPaid(order: PlanOrder): Promise<boolean> {
  const remote = await lookupCheckout(order.id);
  if (remote?.status !== "claimed" && remote?.status !== "confirmed") {
    return false;
  }
  await flagPaid(order).catch((err: unknown) => {
    console.error("paid cancelled order not flagged", order.id, err);
  });
  return true;
}

/** A reject writes the order then reads PayKit, and this runs the other way round, so one of the two sees a
 *  payment confirmed while both ran. True when the order turned out cancelled. */
export async function flagIfRejected(id: string): Promise<boolean> {
  const order = await getOrder(id);
  if (order?.status !== "cancelled" || order.problem === CLOSED_AS_REFUNDED) {
    return false;
  }
  await flagPaid(order).catch((err: unknown) => {
    console.error("confirmed cancelled order not flagged", id, err);
  });
  return true;
}

/** The unclaim can land while its response is lost, so its failure counts only if PayKit still shows the claim. */
export async function withdrawClaim(
  orderId: string,
  transactionId: string,
): Promise<PaykitLookup | null> {
  try {
    return await unclaimCheckout(transactionId);
  } catch (err) {
    const again = await lookupCheckout(orderId).catch(() => undefined);
    if (again === undefined || again?.status === "claimed") throw err;
    return again;
  }
}
