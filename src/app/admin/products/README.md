# Products

Team-gated operational view of live kits. The server page fetches each kit through the existing HTTP metrics boundary; ProductHealthCard displays returned health, freshness and latency without inventing missing values (missing fields read "No data yet"). ProductHealthBadge owns the shared Reporting, Lagging and Down labels and variants. DOM tests cover all three states.

`TenantHealthSection` (below the cards) is the per-vendor incident table that used to be `/admin/health`: vendors with incidents in the last 72 hours, or work stuck or needing attention, on any kit they are active on. It passes each vendor's `active` kit slugs, plus `printkit` for vendors whose PrintKit entitlement sync row grants access (`loadEmailsWithSyncRow`; PrintKit has no grants; a failed lookup falls back to grant-only health), to `getTenantHealth()` (`@/lib/tenant-health`) and renders a `DataTable` with an overall badge, one column per live or push-only kit ("No data" when a kit failed or timed out, "-" when the vendor is not on it) and the latest incident time ("None" when there is none). `getTenantHealth` calls each kit's `/api/merqo/vendor-activity` (6 at a time, 3000 ms timeout); payloads carry incident kinds, counts, reference ids and codes only.

`/admin/health` redirects here.

Page header follows the shared admin pattern (Admin eyebrow, display title equal to the nav label, one-line description) and sets its browser title via `metadata`.

Tiles show "No data yet" in place of a figure when a kit does not report one.

Empty states use the shared `EmptyState size="compact"` from `@merqo/ui`; there is no local dashed box.

Money shows through `formatMoney` and relative times through `RelativeTime` (`@/components/relative-time`, a client wrapper over `Timestamp` from `@merqo/ui`, which breaks when rendered from a server component); there are no local copies of either.

Tenant health badges use the shared `Badge` (`soft-destructive`, `muted`, `success`).

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`.

- `tenant-health-table.tsx`: client table for the vendor-health rows with 20 per page; a vendor with an account links to their page by id, one without is plain text, as is every one when the lookup fails; the Overall column uses the same status vocabulary as the kit cells, and `tenant-health-section.tsx` adds a one-line legend.

The page uses `ADMIN_MAIN` from `@merqo/ui` for the shared staff-page width.
