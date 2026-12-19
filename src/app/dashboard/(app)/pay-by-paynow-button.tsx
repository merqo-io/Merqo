"use client";

import { Button } from "@merqo/ui/primitives";
import { useState, useTransition } from "react";
import { startPlanOrderAction } from "@/app/actions/plan-orders";

export function PayByPayNowButton({
  planSlug,
  interval,
  label = "Pay by PayNow",
}: {
  planSlug: string;
  interval?: "month" | "year";
  label?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await startPlanOrderAction(planSlug, interval);
        if (res.success) {
          window.location.assign(res.url);
        } else {
          setError(res.error);
        }
      } catch {
        setError("Could not start the payment. Try again in a moment.");
      }
    });
  }

  return (
    <div>
      <Button
        type="button"
        variant="link"
        onClick={onClick}
        disabled={pending}
        className="h-auto p-0 text-foreground"
      >
        {pending ? "Opening…" : label}
      </Button>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}
