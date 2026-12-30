# Vendors

Team-gated kit access management. Grant and revoke actions validate input and authorize each request on the server. Both run on `runAdminAction`: `merqo.kit-access.grant` is confirmed and logs a started row first, `merqo.kit-access.revoke` also needs a reason (`GrantForm` and `RevokeButton` use `AdminActionDialog`). Their rows have no target, because the email may have no account; the Activity log finds them by `detail.email`. A revoked entry comes back if a live kit still reports the email as an active vendor at the next dashboard check.

The list page header shows the founder slots left out of 20 (`countFounders` in `@/lib/entitlements/store`). Subscriptions, event passes and kit entitlements are managed per vendor in `[id]/`.

A vendor page is addressed by account id (`/admin/vendors/<user id>`), so the links on these pages carry no email. Known limit: the Overview waitlist links and old bookmarks still carry it until followed. `?no-account=1` explains an email link that had no account to go to. The list resolves the ids of the page it shows in one directory pass (`vendorIdsByEmail` in `@/lib/admin`). An address with no account has no page: it shows as plain text, and its kits and revoke control stay in the list.

`page.tsx` is `@merqo/ui`'s `AdminVendorList`, with its search, filters and page held in the URL (`q`, `access` for the grant status, `kit`, `page`; 25 a page). Rows come from `@/lib/admin-vendors`. The hub has no vendor health status for the whole list, so the template's Status column is off and the "Status" filter is over kit grants (active, waitlist, needs setup); status and kit together must match one grant. A read that fails shows the template's failed state. `LinkComponent` renders an address with no account as text.

The search is the template's `?q=`, as on every kit, so search text, often an email address, lands in the URL and in browser history.

`loading.tsx` is `AdminVendorListSkeleton`, at the same width as the shared list. `revoke-button.tsx` is a quiet ghost button with a full-size touch target, red only in the confirm dialog. The grant form hints "Pick a kit to grant access." while submit is disabled. Grant and revoke errors read "Could not grant access. Try again." and "Could not revoke access. Try again."

Buttons, inputs, labels and selects, and cn, are imported from `@merqo/ui/primitives`; there are no local copies. Server Actions here return the shared `ActionResult` from `@merqo/ui/kit-api`.
