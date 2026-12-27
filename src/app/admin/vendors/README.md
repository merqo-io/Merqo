# Vendors

Team-gated kit access management. Grant and revoke actions validate input and authorize each request on the server. RevokeButton supplies email and kit slug to ConfirmAdminAction, which handles confirmation, pending dismissal protection and error recovery. Vendor list and grant-form behavior remain domain-specific.

The list page header shows the founder slots left out of 20 (`countFounders` in `@/lib/entitlements/store`). Subscriptions, event passes and kit entitlements are managed per vendor in `[id]/`.

A vendor page is addressed by account id (`/admin/vendors/<user id>`), so the links on these pages carry no email. Known limit: the Overview waitlist links and old bookmarks still carry it until followed. `?no-account=1` explains an email link that had no account to go to. The list resolves every id in one directory pass (`vendorIdsByEmail` in `@/lib/admin`). An address with no account has no page: it shows as plain text, and its kits and revoke control stay in the list.

The `loading.tsx` skeleton is a `role="status"` region with `aria-busy`, an `sr-only` label and a reduced-motion fallback.

Page header follows the shared admin pattern (Admin eyebrow, display title equal to the nav label, one-line description) and sets its browser title via `metadata`.

Grant and revoke errors read "Could not grant access. Try again." and "Could not revoke access. Try again."

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

Server Actions here return the shared `ActionResult` from `@merqo/ui/kit-api`.

Empty states use the shared `EmptyState size="compact"` from `@merqo/ui`; there is no local dashed box.

`vendor-list.tsx` filters with the shared `SearchField` (clear button, Escape to clear) plus status and kit selects.

Kit status badges in the vendor list use the shared `Badge` (`success` or `muted`).

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`. Its `loading.tsx` uses `Skeleton` and the shared `ListSkeleton`.

The kit and status filters size to their content (full width on mobile); the grant form hints "Pick a kit to grant access." while submit is disabled; the revoke button is a red outline `xs` button.

- `vendor-list.tsx` pages the filtered vendors 20 at a time (the page resets when a filter changes), shows a result count and kit display names; `revoke-button.tsx` is a quiet ghost button, red only in the confirm dialog.
