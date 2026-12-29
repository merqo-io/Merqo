# Team

Team-gated membership management. Server actions validate input, enforce team authorization and prevent self-removal. Adding (`merqo.team.add`) and removing (`merqo.team.remove`) are high risk on `runAdminAction`: each is confirmed with a reason in an `AdminActionDialog` and logs a started row before the change. A write that throws may still have been saved, so the page is refreshed after a failed write as well as a successful one. The id to remove is validated and lower-cased, so your own id is refused in any case. The account is looked up before the add runs, so an address with no account never reaches the log. The add-team email placeholder uses the `merqo.io` domain.

Team-facing messages write the brand as lowercase "merqo" (for example, "No merqo account for that email yet").

Add and remove failures name the action ("Could not add that team member. Try again.") and log the raw error server-side instead of surfacing it.

The `loading.tsx` skeleton is a `role="status"` region with `aria-busy`, an `sr-only` label and a reduced-motion fallback.

Page header follows the shared admin pattern (Admin eyebrow, display title equal to the nav label, one-line description) and sets its browser title via `metadata`.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

Server Actions here return the shared `ActionResult` from `@merqo/ui/kit-api`.

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`. Its `loading.tsx` builds its member rows from `Skeleton` so they keep the list's grid.

The remove-member button is a red outline button at least 44px square, named for screen readers "Remove <member> from the team" through the dialog's `triggerAriaLabel`.

- `page.tsx` uses the shared admin width (`ADMIN_MAIN`), pages the member list through `PagedList` as a grid (one column, two from `md`, three from `xl`) and marks the signed-in member with a small `Badge`.
