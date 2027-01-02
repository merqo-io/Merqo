"use client";
import { useState, useTransition } from "react";
import { AdminActionDialog } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import type { ActionResult } from "@merqo/ui/kit-api";
import { admin } from "@/lib/admin-manifest";
import {
  cancelPlanOrderAction,
  checkPlanOrderAction,
  closeRefundedPlanOrderAction,
  confirmPlanOrderAction,
  rejectPlanOrderAction,
  retryPlanOrderGrantAction,
} from "./actions";

const TOUCH = "min-h-11";

export function OrderButtons({
  id,
  order,
  open,
  cancellable,
  stuck,
  confirmable = false,
  rejectable = false,
  closable = false,
  closeOnly = false,
}: {
  id: string;
  /** Plan, vendor and amount, so a dialog says which order it acts on. */
  order: string;
  open: boolean;
  cancellable: boolean;
  stuck: boolean;
  confirmable?: boolean;
  rejectable?: boolean;
  closable?: boolean;
  /** Hides every action but closing, for an order part way through one. */
  closeOnly?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // The message also stays on the card: a refusal can refresh the page into a
  // state with no button, which takes its open dialog with it.
  async function run(action: () => Promise<ActionResult>) {
    setError(null);
    const res = await action();
    if (!res.success) setError(res.error);
    return res;
  }

  const refusal = error && (
    <span className="text-xs text-destructive">{error}</span>
  );
  // A refusal can refresh the page into a closed order; its message still shows.
  if (!open) return refusal;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!closeOnly && (
        <Button
          type="button"
          variant="outline"
          className={TOUCH}
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await run(() => checkPlanOrderAction({ id }));
            })
          }
        >
          {pending ? "Checking…" : "Check payment"}
        </Button>
      )}
      {confirmable && (
        <AdminActionDialog
          capability={admin.capabilities["merqo.plan-order.confirm"]}
          triggerLabel="Confirm payment"
          triggerVariant="default"
          className={TOUCH}
          disabled={pending}
          title="Confirm this payment?"
          description={`${order}. Only confirm if the money is in your bank app. If the checks pass, PayKit marks the payment confirmed and the plan is granted. Check the order card afterwards.`}
          confirmLabel="Yes, I received it"
          cancelLabel="Not yet"
          pendingLabel="Confirming…"
          onAction={() => run(() => confirmPlanOrderAction({ id }))}
        />
      )}
      {rejectable && (
        <AdminActionDialog
          capability={admin.capabilities["merqo.plan-order.reject"]}
          triggerLabel="Reject"
          triggerVariant="ghost"
          className={TOUCH}
          disabled={pending}
          title="Reject this payment?"
          description={`${order}. Only reject if the money is not in your bank app. The claim is withdrawn in PayKit and the order is cancelled, so the vendor can order again. The vendor gets an email. Your reason stays in the activity log and is not sent.`}
          confirmLabel="Reject payment"
          cancelLabel="Keep order"
          pendingLabel="Rejecting…"
          onAction={({ reason }) =>
            run(() => rejectPlanOrderAction({ id, reason }))
          }
        />
      )}
      {stuck && (
        <AdminActionDialog
          capability={admin.capabilities["merqo.plan-order.retry-grant"]}
          triggerLabel="Retry grant"
          triggerVariant="default"
          className={TOUCH}
          disabled={pending}
          title="Retry this grant?"
          description={`${order}. The payment is already confirmed. The plan is granted if the checks pass, and no money moves. Check the order card afterwards.`}
          confirmLabel="Retry grant now"
          cancelLabel="Not yet"
          pendingLabel="Retrying…"
          onAction={() => run(() => retryPlanOrderGrantAction({ id }))}
        />
      )}
      {cancellable && (
        <AdminActionDialog
          capability={admin.capabilities["merqo.plan-order.cancel"]}
          triggerLabel="Cancel"
          triggerVariant="ghost"
          className={TOUCH}
          disabled={pending}
          title="Cancel this order?"
          description={`${order}. The order will not be granted, but its payment page can still take money, which is then flagged for a refund. An order PayKit shows as paid or claimed is not cancelled. Your reason is saved with this action in the activity log.`}
          confirmLabel="Cancel order"
          cancelLabel="Keep order"
          pendingLabel="Cancelling…"
          onAction={({ reason }) =>
            run(() => cancelPlanOrderAction({ id, reason }))
          }
        />
      )}
      {closable && (
        <AdminActionDialog
          capability={admin.capabilities["merqo.plan-order.close-refunded"]}
          triggerLabel="Close as refunded"
          triggerVariant="ghost"
          className={TOUCH}
          disabled={pending}
          title="Close this order as refunded?"
          description={`${order}. Refund the vendor first. This does not move money. The order is closed and will not be granted. Your reason is saved with this action in the activity log.`}
          confirmLabel="Yes, I refunded it"
          cancelLabel="Keep order"
          pendingLabel="Closing…"
          onAction={({ reason }) =>
            run(() => closeRefundedPlanOrderAction({ id, reason }))
          }
        />
      )}
      {refusal}
    </div>
  );
}
