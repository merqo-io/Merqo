# admin/plan-orders

## Purpose

Team-only list of vendor PayNow plan orders. Gated by the admin layout's
`requireMerqoTeam()`; returns 404 unless `PLAN_ORDERS_ENABLED=true`.

## Contents

- `page.tsx`: `PlanOrdersPage` (`revalidate = 0`), the latest 200 orders, one column below `xl` and two from it, with
  vendor email, the PayKit payment reference (paid-claimed orders add a "Review in PayKit" link), plan, interval (omitted for the one-off Event Pass), amount, a Founder badge, status, grant reference and who granted it.
  Shows orders that are paid but whose grant did not finish (confirmed, claim
  set, no grant reference) and orders PayKit disagreed on (`problem`).
- `order-buttons.tsx`: "Check payment" (runs at once), "Confirm payment" (paid-claimed orders),
  "Reject" (paid-claimed orders), "Retry grant" (stuck orders), "Cancel" (pending orders) and "Close as refunded" (confirmed orders
  with no live claim and orders with a PayKit mismatch, expired ones included). All but the check
  open a shared `AdminActionDialog` that names the order; rejecting, cancelling and closing also need a reason.
  An order part way through a close is labelled and offers only the close button.
- `actions.ts`: `checkPlanOrderAction` (reconcile with PayKit, grants once
  confirmed), `confirmPlanOrderAction` (confirms the claimed payment in PayKit,
  then grants; the only way a vendor PayNow order completes; see below), `retryPlanOrderGrantAction` (only once the claim is past the 10 minute stale window),
  `rejectPlanOrderAction` (high, reason required, the vendor is emailed and the
  reason is not sent; see `rejectOrder`. When the cancelled order turns out
  paid, `paid_after_cancel` is shown as an error, no plan is started and no
  email is sent),
  `cancelPlanOrderAction` (unpaid orders only; refused when PayKit shows
  the order paid or claimed) and `closeRefundedPlanOrderAction` (refused while a
  grant is running or once the vendor has what the order paid for; a failure
  after the closing marker is written says the order will not be granted and to
  press the button again, and an earlier one says it may still be granted).
- `actions.test.ts`: flag-off refusal, each refusal and the audit rows.
- `order-buttons.dom.test.tsx`: the buttons, their dialogs and the error they show.
- `page.dom.test.tsx`: which label and buttons each order state gets.

## Audit

Each action runs as a `merqo.plan-order.*` capability through `runAdminAction`,
with the order id as the target. Confirm, retry, cancel and close save a
`started` row before anything changes (no row, no change) and then `completed`
or `failed`. A check has no `started` row and no runner row on failure.

On a confirm, `completed` means the action ran, not that the order was granted:
it can end `waiting`, `unchanged`, `claimed` or `expired`, and the outcome row
beside it says which.

The runner's detail is fixed before the write, so check, confirm and retry add a
row of their own holding `outcome`, order `status` and `grant_ref`. A
successful check therefore writes two rows: that one and the runner's, whose
detail is empty. A refused close adds a row with the close outcome, so
`unfinished` (the order will never be granted) can be told from `not_closable`.

A `mismatch` records no grant, but PayKit may already have confirmed the money,
and a grant may have run without being recorded, so check the vendor's plan
before refunding. It is never logged as completed. On a check or a confirm staff
still see success and the order shows its `problem`; a retry shows an error.

## Confirm payment

`confirmPlanOrderAction` calls `confirmAndGrantOrder` with the admin as actor.
Its `onConfirmed` callback writes a row (`outcome: confirmed_in_paykit`) as
soon as PayKit confirms, before the grant, so the confirmation is on record even
if the grant fails. A lost row does not stop the grant. What the admin sees:

- `closing`: "This order is being closed as refunded. Use Close as refunded to
  finish."
- `not_confirmable`: "Only an order the vendor marked as paid can be
  confirmed."
- `already_confirmed`: "That payment is already confirmed. Use Check payment,
  or Retry grant once it is offered."
- `paykit_not_found`: "PayKit has no record of that payment. Check the
  order." Also recorded as `outcome: paykit_not_found`.
- `cancelled`: "The payment is confirmed in PayKit, but the order was
  cancelled, so no plan was started. Refund it or grant the plan by hand." Also
  recorded as `outcome: cancelled`, and the page revalidates.
- `mismatch`: not a refusal message. The action succeeds and the order shows its
  `problem` on the page. See Audit above for what may already have happened.
- Any other outcome: success, and the page revalidates.

## Parent

[admin](../README.md)

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`.

- `page.tsx` loads the latest 200 orders, pages them through `PagedList`, shows the status as a `Badge`, a readable plan name and a shortened grant reference (`order-label.ts` holds `planLabel`, `statusLabel` and `shortRef`; the first two use `humanizeSlug` from `@/lib/humanize`).
