"use client";
import { useState, useTransition } from "react";
import { Button } from "@merqo/ui/primitives";
import {
  cancelPlanOrderAction,
  checkPlanOrderAction,
  retryPlanOrderGrantAction,
} from "./actions";

export function OrderButtons({
  id,
  open,
  cancellable,
  stuck,
}: {
  id: string;
  open: boolean;
  cancellable: boolean;
  stuck: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: typeof checkPlanOrderAction) {
    setError(null);
    startTransition(async () => {
      const res = await action({ id });
      if (!res.success) setError(res.error);
    });
  }

  if (!open) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={pending}
        onClick={() => run(checkPlanOrderAction)}
      >
        {pending ? "Checking…" : "Check payment"}
      </Button>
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
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
