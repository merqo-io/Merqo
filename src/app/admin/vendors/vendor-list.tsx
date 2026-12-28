"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState, SearchField } from "@merqo/ui";
import { filterVendorGrants } from "@/lib/vendor-grants";
import type {
  GrantStatus,
  ProductOption,
  VendorGrant,
} from "@/lib/vendor-grants";
import { Badge } from "@merqo/ui/primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@merqo/ui/primitives";
import { PagedList } from "../paged-list";
import { RevokeButton } from "./revoke-button";

export function VendorList({
  grants,
  vendorIds,
  products,
}: {
  grants: VendorGrant[];
  /** Keyed by lowercased email; a vendor with no account has no entry. */
  vendorIds: Record<string, string>;
  products: ProductOption[];
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<GrantStatus | "all">("all");
  const [slug, setSlug] = useState("all");

  const filtered = useMemo(
    () => filterVendorGrants(grants, { query, status, slug }),
    [grants, query, status, slug],
  );

  const noun = grants.length === 1 ? "vendor" : "vendors";
  const countLabel =
    filtered.length === grants.length
      ? `${grants.length} ${noun}`
      : `${filtered.length} of ${grants.length} vendors`;

  return (
    <>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <SearchField
          id="vendor-search"
          aria-label="Search by email"
          value={query}
          onValueChange={setQuery}
          placeholder="Search by email…"
          wrapperClassName="sm:w-72"
        />
        <Select
          value={status}
          onValueChange={(v) => setStatus(v as GrantStatus | "all")}
        >
          <SelectTrigger aria-label="Status" className="sm:w-auto sm:min-w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="waitlist">Waitlist</SelectItem>
          </SelectContent>
        </Select>
        <Select value={slug} onValueChange={setSlug}>
          <SelectTrigger aria-label="Kit" className="sm:w-auto sm:min-w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All kits</SelectItem>
            {products.map((p) => (
              <SelectItem key={p.slug} value={p.slug}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
        {countLabel}
      </p>

      {filtered.length === 0 ? (
        <EmptyState
          size="compact"
          className="mt-4"
          title={
            grants.length === 0
              ? "No vendors yet. Approved requests show up here."
              : "No vendors match these filters."
          }
        />
      ) : (
        <PagedList
          key={`${query}|${status}|${slug}`}
          className="mt-3 space-y-2"
        >
          {filtered.map((v) => (
            <li
              key={v.email}
              // secondary treatment — a list row, not the vendor's own active kit
              className="rounded-xl border bg-secondary/30 p-4"
            >
              {vendorIds[v.email.toLowerCase()] ? (
                <Link
                  href={`/admin/vendors/${vendorIds[v.email.toLowerCase()]}`}
                  className="font-medium break-all hover:underline"
                >
                  {v.email}
                </Link>
              ) : (
                <span className="font-medium break-all">{v.email}</span>
              )}
              <div className="mt-2.5 flex flex-wrap gap-2">
                {v.kits.map((k) => (
                  <Badge
                    key={k.slug}
                    variant="outline"
                    className="gap-1.5 bg-background py-1 pl-2.5 pr-1"
                  >
                    <span>{k.name}</span>
                    <Badge
                      variant={k.status === "active" ? "success" : "muted"}
                      className="border-0 px-1.5 py-0"
                    >
                      {k.status}
                    </Badge>
                    <RevokeButton email={v.email} slug={k.slug} />
                  </Badge>
                ))}
              </div>
            </li>
          ))}
        </PagedList>
      )}
    </>
  );
}
