# src/app/admin/print-jobs

Team-gated, read-only list of recent PrintKit print jobs across all vendors, for triaging label printing.

- `page.tsx` gates with `requireMerqoTeam()`, resolves the PrintKit registry row from `listPushOnlyProducts()` (PrintKit is push-only, so `listLiveProducts()` excludes it) and calls `getPrintJobs` with the `status` and `email` search params.
- `print-jobs-view.tsx` renders the 24h count tiles, the table, and the explicit "Couldn't load print jobs from printkit" (with reason) and "No print jobs match" states. A row is flagged Stuck when it is queued, or sent without `printedAt`, for more than 5 minutes. The table scrolls horizontally inside its container on narrow screens.
- `print-jobs-filters.tsx` is a plain GET form (status Select with readable labels, vendor email input).
- Vendor cells link to the vendor page by account id; an address with no account is plain text, as is every address when the lookup fails.
- `print-jobs-view.tsx` is a client component: the table is paged 20 rows at a time through `DataTable` `pagination`, the Source column reads as kit plus a readable reference, and the Created column shows one date.

The page asks PrintKit for `PRINT_JOBS_LIMIT` (100) jobs and shows "Showing the latest 100 jobs." when that many come back. Source cells show the kit name, plus "Customer receipt" or "Label N" when the reference is one of those; other references are not shown.

The page uses `ADMIN_MAIN` from `@merqo/ui` for the shared staff-page width.
