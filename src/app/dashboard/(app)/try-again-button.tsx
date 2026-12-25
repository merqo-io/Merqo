"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@merqo/ui/primitives";

export function TryAgainButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      className="min-h-11 w-full sm:w-auto sm:self-start"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? "Trying again" : "Try again"}
    </Button>
  );
}
