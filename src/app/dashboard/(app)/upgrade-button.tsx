"use client";

import { Button } from "@merqo/ui/primitives";
import { useState, useTransition } from "react";
import { requestUpgrade } from "@/app/actions/upgrade";

/** Ask the team for an upgrade without leaving the dashboard; show the result inline. */
export function UpgradeButton({ slug }: { slug: string }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<"idle" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    startTransition(async () => {
      try {
        const res = await requestUpgrade(slug);
        if (res.success) {
          setState("sent");
        } else {
          setState("error");
          setError(res.error);
        }
      } catch {
        setState("error");
        setError("Unable to request an upgrade. Please try again.");
      }
    });
  }

  if (state === "sent") {
    return (
      <p className="text-sm font-medium text-muted-foreground">
        Request sent, we&apos;ll set you up shortly.
      </p>
    );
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
        {pending ? "Sending…" : "Request upgrade"}
      </Button>
      {state === "error" && error && (
        <p className="mt-1 text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}
