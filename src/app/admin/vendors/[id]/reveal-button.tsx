"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@merqo/ui/primitives";

/** Keeps a rarely used form out of sight until the admin asks for it. */
export function RevealButton({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "Hide" : label}
      </Button>
      {open && children}
    </div>
  );
}
