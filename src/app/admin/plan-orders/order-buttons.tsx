"use client";
import { useState, useTransition } from "react";
import { Button } from "@merqo/ui/primitives";
import {
  cancelPlanOrderAction,
  checkPlanOrderAction,
  closeRefundedPlanOrderAction,
  confirmPlanOrderAction,
  retryPlanOrderGrantAction,
} from "./actions";

export function OrderButtons({
  id,
  open,
  cancellable,
  stuck,
  confirmable = false,
  closable = false,
  closeOnly = false,
}: {
  id: string;
  open: boolean;
  cancellable: boolean;
  stuck: boolean;
  confirmable?: boolean;
  closable?: boolean;
  /** Hides every action but closing, for an order part way through one. */
  closeOnly?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);

  function run(action: typeof checkPlanOrderAction) {
    setError(null);
    setConfirming(false);
    setClosing(false);
    startTransition(async () => {
      const res = await action({ id });
      if (!res.success) setError(res.error);
    });
  }

  if (!open) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!closeOnly && (
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={pending}
          onClick={() => run(checkPlanOrderAction)}
        >
          {pending ? "Checking…" : "Check payment"}
        </Button>
      )}
      {confirmable &&
        (confirming ? (
          <>
            <span className="text-xs">
              Only confirm if the money is in your bank app.
            </span>
            <Button
              type="button"
              size="xs"
              disabled={pending}
              onClick={() => run(confirmPlanOrderAction)}
            >
              Yes, I received it
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              Not yet
            </Button>
          </>
        ) : (
          <Button
            type="button"
            size="xs"
            disabled={pending}
            onClick={() => setConfirming(true)}
          >
            Confirm payment
          </Button>
        ))}
      {stuck && (
        <Button
          type="button"
          size="xs"
          disabled={pending}
          onClick={() => run(retryPlanOrderGrantAction)}
        >
          Retry grant
        </Button>
      )}
      {cancellable && (
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={pending}
          onClick={() => run(cancelPlanOrderAction)}
        >
          Cancel
        </Button>
      )}
      {closable &&
        (closing ? (
          <>
            <span className="text-xs">
              Refund the vendor first. This does not move money.
            </span>
            <Button
              type="button"
              size="xs"
              variant="destructive"
              disabled={pending}
              onClick={() => run(closeRefundedPlanOrderAction)}
            >
              Yes, I refunded it
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={pending}
              onClick={() => setClosing(false)}
            >
              Keep order
            </Button>
          </>
        ) : (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={pending}
            onClick={() => setClosing(true)}
          >
            Close as refunded
          </Button>
        ))}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
