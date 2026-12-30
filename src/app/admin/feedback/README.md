# src/app/admin/feedback

Team-gated feedback overview with bounded reads: 200 hub responses and 500 kit responses. Query failures surface as errors instead of an empty feedback state. NPS totals and comment lists are derived from the same fetched rows.

Page header follows the shared admin pattern (Admin eyebrow, display title equal to the nav label, one-line description) and sets its browser title via `metadata`.

Empty states use the shared `EmptyState size="compact"` from `@merqo/ui`; there is no local dashed box.

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`.

The kit badge text is sized in rem so the text-size setting scales it.

Small labels use `text-xs`, the 12px floor, not an arbitrary size below it.

Each per-kit NPS card is titled with the kit display name from `KITS`, falling back to the slug.

- `page.tsx` pages both comment lists through `PagedList`, shows each comment's kit by display name, and labels the NPS card with its cap only when that cap is reached.

The page uses `ADMIN_MAIN` from `@merqo/ui` for the shared staff-page width.
