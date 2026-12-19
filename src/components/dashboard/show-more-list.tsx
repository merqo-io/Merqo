"use client";

import { Children, useState, type ReactNode } from "react";
import { Button } from "@merqo/ui/primitives";

/** Renders the first `limit` children in a `ul` or `div`; a toggle reveals the rest. */
export function ShowMoreList({
  as: Container = "div",
  limit,
  className,
  children,
}: {
  as?: "ul" | "div";
  limit: number;
  className?: string;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const items = Children.toArray(children);
  const hidden = items.length - limit;
  const visible = expanded || hidden <= 0 ? items : items.slice(0, limit);

  return (
    <>
      <Container className={className}>{visible}</Container>
      {hidden > 0 && (
        <Button
          type="button"
          variant="link"
          size="sm"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 h-auto p-0 text-xs text-muted-foreground"
        >
          {expanded ? "Show fewer" : `Show ${hidden} more`}
        </Button>
      )}
    </>
  );
}
