# requests

## Purpose

The queue of plan changes vendors asked for from their dashboard
(`merqo.subscription_requests`, one pending request per vendor). The team
resolves a request by making the change on the vendor page, or declines it.

## Contents

- `page.tsx`: `RequestsPage` (`revalidate = 0`, team-gated). Lists pending
  requests oldest first with kind, vendor email, requested plan and note. Each
  row links to `/admin/vendors/<user id>?request=<id>` (the vendor page prefills
  the plan and resolves the request when the change is saved) and has a Decline
  control.
- `page.test.tsx`: empty state, a request row with its links, an unresolved
  vendor email.
- `actions.ts`: `declineRequestAction`, zod-validated, team-gated, run through
  `runAdminAction` as `merqo.subscription-request.decline`.
- `actions.test.ts`: access refused, decline, bad id, already closed, write
  and record failures.
- `decline-button.tsx`: `DeclineButton`, a confirm in the shared
  `AdminActionDialog`, with `decline-button.dom.test.tsx`.

## Parent

[admin](../README.md)

Page header follows the shared admin pattern (Admin eyebrow, display title equal to the nav label, one-line description) and sets its browser title via `metadata`.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

Server Actions here return the shared `ActionResult` from `@merqo/ui/kit-api`.

Empty states use the shared `EmptyState size="compact"` from `@merqo/ui`; there is no local dashed box.

The request status badge is the shared `Badge` from `@merqo/ui/primitives`.

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`.

The decline button is a red outline button, 44px high. A refusal shows in the
dialog and as a toast, since the row can leave the page with its dialog.

- `page.tsx` pages the pending requests through `PagedList`.

The page uses `ADMIN_MAIN` from `@merqo/ui` for the shared staff-page width.
