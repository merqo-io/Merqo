"use client";

import { useState, type ReactNode } from "react";
import { DataTablePager, useDataTablePage } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";

const PAGE_SIZE = 5;

/** Ended rows tucked behind a toggle, five to a page once opened. */
export function PastRows({ noun, rows }: { noun: string; rows: ReactNode[] }) {
  const [open, setOpen] = useState(false);
  const { page, setPage, pageCount } = useDataTablePage(rows.length, PAGE_SIZE);
  if (rows.length === 0) return null;
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? `Hide past ${noun}` : `Show ${rows.length} past ${noun}`}
      </Button>
      {open && (
        <>
          <ul className="space-y-2">{visible}</ul>
          {pageCount > 1 && (
            <DataTablePager
              page={page}
              pageCount={pageCount}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
