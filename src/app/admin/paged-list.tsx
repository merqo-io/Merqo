"use client";
import { Children, type ReactNode } from "react";
import { DataTablePager, useDataTablePage } from "@merqo/ui";

/** One page of keyed children with the shared pager; remount with a new `key` to return to page 1. */
export function PagedList({
  children,
  as: As = "ul",
  className,
  pageSize = 20,
}: {
  children: ReactNode;
  as?: "ul" | "div";
  className?: string;
  pageSize?: number;
}) {
  const items = Children.toArray(children);
  const { page, setPage, pageCount } = useDataTablePage(items.length, pageSize);
  const visible = items.slice((page - 1) * pageSize, page * pageSize);
  return (
    <>
      <As className={className}>{visible}</As>
      {pageCount > 1 && (
        <DataTablePager
          page={page}
          pageCount={pageCount}
          onPageChange={setPage}
        />
      )}
    </>
  );
}
