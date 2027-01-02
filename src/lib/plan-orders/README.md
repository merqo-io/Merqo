# plan-orders

## Purpose

A vendor pays for any active `merqo.plans` row by the owner's PayNow through
PayKit; the hub grants the plan once PayKit shows the payment confirmed. The
amount always comes from the catalog (copied onto the order at creation), and
the whole feature is off unless `PLAN_ORDERS_ENABLED` is exactly `true`.

## Contents

- `flag.ts`: `planOrdersEnabled()`.
- `late-payment.ts`: payments that meet a cancelled order. `flagIfPaid` flags
  one and alerts the founder, `flagIfRejected` does so for a payment confirmed
  while the order was being rejected, `withdrawClaim` unclaims in PayKit.
- `vendor-email.ts`: `emailVendor(order, kind)`, best effort and never throws.
  "started" goes once, when the grant is recorded; "payment_not_found" once,
  from the rejection that wins and only when `rejectOrder` answers `rejected`.
- `problems.ts`: the `problem` texts that code depends on. `NOT_GRANTED` starts
  the problem of a paid, ungranted order (`PAYKIT_MISMATCH` one that PayKit
  disagrees with); `PAID_AFTER_CANCEL` and `CLOSED_AS_REFUNDED` take a
  cancelled order out of the payment check. `PAYMENT_REJECTED` marks an order
  staff rejected, which stays in that check. `ALERT_NOT_SENT` ends a problem
  whose founder alert failed. `CLOSING_AS_REFUNDED` starts the marker of an
  order part way through a close (`closingMarker`, `isClosing`,
  `problemBeforeClosing`); it keeps the problem it replaced and holds a token
  unique to the attempt, which the admin is not shown.
- `site-origin.ts`: `planOrdersOrigin()`, this site's origin from
  `PLAN_ORDERS_RETURN_ORIGIN`, for the link in the claim alert.
- `renewal.ts`: `renewalState(subs, planSlug, nowMs)` says whether a vendor can
  pay again for a plan (`none` for a first purchase, `contact` when paused or
  scheduled to change, `early` more than `RENEW_WINDOW_DAYS` before the end,
  then `due`, `grace`, `ended`) and `renewalStart` gives when the paid period
  begins. Shared by the service and the dashboard section.
- `grant.ts`: grants a claimed order (subscription or event pass), records why
  a paid one is stuck, and holds `STALE_CLAIM_MS`.
- `close.ts`: `closeAsRefunded` and `isClosable`.
- `stuck-store.ts`: the writes for stuck and refunded orders
  (`raiseStuckProblem`, `clearStuckProblem`, `markAlertUnsent`, `markClosing`,
  `removeClosingMarker`, `clearGrantedMarker`, `closeAsRefundedOrder`,
  `flagCancelledOrder`).
- `claim-store.ts`: `listClaimedOrders` (`paid_claimed` orders, oldest first).
- `pending-store.ts`: `returnToPending`, which puts a claimed order back to
  `pending` and says when the one-pending index blocks the move.
- `store.ts`: `merqo.plan_orders` reads and writes (migrations `0049`, `0059`).
  `listOwnOrders` uses the session client so RLS scopes it to the vendor; the
  rest use the service client. `transition` and `claimGrant` are conditional
  updates, so concurrent runs cannot double-apply. `claimGrant` and
  `reclaimStaleGrant` return the claim timestamp and `releaseGrant` only
  clears the claim with that timestamp, so a failed run never clears another
  run's claim. `reclaimStaleGrant` takes over a claim older than the stale
  window after a dead run. `reserveGrantRef` fixes an event pass id in
  `grant_ref` (first writer wins) before the pass is minted, and
  `eventPassExists` tells a retry whether that pass row exists. `listOpenOrders`
  keeps orders that expired in the last 30 days so a late payment is granted.
  `listActivePasses` (service role, filtered by `vendor_id`) returns the
  still-running event passes behind a vendor's granted orders' `grant_ref`s.
  `reservePeriodStart` fixes `period_start` (first writer wins, null when a
  unique index refuses it) before a subscription grant and
  `replacePeriodStart` moves it for the claim holder only. `setProblem` never
  writes to a cancelled order or over the closing marker. `raiseStuckProblem`
  is true only for the run that first made an order stuck or took over an unsent
  alert, `clearStuckProblem` drops only that kind of
  problem, and `closeAsRefundedOrder` is conditional on the caller's claim.
  `markGranted` only records on a `confirmed` order. No update uses a root `or`
  filter (PostgREST before 14.4 applies it to the returned row too).
  `countOrdersSince` backs the daily limit. `listCancelledCheckouts` pages by
  id for the sweep; `listVendorCancelledCheckouts` returns a vendor's newest 5.
  `listCancelledCheckouts` (at most 50, newest first) and
  `flagCancelledOrder` serve the paid-after-cancel check. `periodStartSupported` and `readPeriodStart` treat only
  Postgres `42703` and PostgREST `PGRST204` as "column not there yet".
  `unfinishedGrant` names another paid order for the plan whose start is
  fixed but not granted.
- `service.ts` (renewal and late payments): a waiting order records the
  blocking order in `problem`; an admin fixes the cause, then runs Check
  payment on the blocking order first. A fixed start moves only when the vendor
  has no subscription row for the plan; otherwise it is kept, with a `problem`
  once it is a day old. `reconcileOpenOrders` also looks up orders cancelled
  recently: a claimed or confirmed payment on one gets a `problem` and one
  founder alert, and is never granted. An alert that does not send, here or for
  a stuck order, leaves ` (alert not sent)` on the `problem`, and the next run
  that meets the order sends it again.
- `service.ts`: `orderAmountCents(plan, interval, founder)` (the only place an
  order amount is computed: monthly, or `annualCents` for a year, from the
  founder price when `founder`),
  `startPlanOrder` (founder price when `loadFounderPricing` says new or
  renewal; reuse the pending order, replacing it if its amount or founder flag
  is stale, or create one; replay the
  PayKit checkout keyed by the order id, return the pay URL), `reconcileOrder`
  (PayKit status to order status; the run that wins `claimGrant` grants through
  `grantSubscription` or `mintEventPass`, records `grant_ref`, then pushes
  entitlements; a failed grant releases the claim for the next run; a claim
  older than 10 minutes that never finished is reclaimed, and a retry reuses
  the reserved event pass id, minting only when that row is missing, so one
  payment never grants twice; the overlap with a different live plan is re-checked
  at grant time and a grant that now overlaps is refused with a `problem`, and
  the admin's Check payment retries it; a subscription's period start is fixed
  on the order first, and waits while an earlier order for the plan is
  unfinished;
  pending orders older than 7 days expire but are still looked up, so a late
  payment grants; a PayKit answer whose amount or order reference differs is
  refused and stored in `problem`; a paid order that is held, refused,
  mismatched or whose grant throws is marked `not granted: ` and alerts the
  founder once; a founder order whose offer filled or closed before the grant is granted as a non-founder at the paid amount and flagged in `problem`), `confirmAndGrantOrder` (admin; see below),
  `reconcileOpenOrders` (cron, return URL),
  `reconcileFromCallback` (PayKit's callback: reconciles one order as
  `callback`, or runs the paid-after-cancel check on a cancelled order that was
  not refunded). `reconcileOrder` moves a claimed order, expired ones included,
  to `paid_claimed` and alerts the founder once; a `paid_claimed` order PayKit
  shows as `pending` again returns to `pending` within the 7 days, or is
  cancelled when a newer pending order holds the plan (after the return it is
  looked up once more, so a fresh claim is not missed). The callback also runs
  the paid-after-cancel check on an order cancelled while it was reconciling,
  `cancelOrder` (asks PayKit first and refuses a paid or claimed order),
  `rejectOrder` (admin; a claimed payment that never arrived: refused once
  PayKit shows it confirmed, withdraws the claim in PayKit, then cancels from
  `paid_claimed`, `pending` or `expired`. A PayKit failure before the cancel leaves the
  order as it was, except an unclaim whose response is lost while PayKit no
  longer shows the claim. After the cancel it runs the paid-after-cancel check
  and answers `paid_after_cancel` when PayKit shows the payment; if that lookup
  fails, the payment check catches it later),
  `closeAsRefunded` (admin; for a confirmed order, or one carrying a PayKit
  mismatch, expired ones included. It writes its own closing marker (a retry
  swaps in a new one, so an earlier attempt cannot remove it), takes the grant claim, refuses and
  restores the old `problem` when a grant is running or a subscription or event
  pass carries the order, then cancels it and frees its period start. An order
  carrying the marker is never reconciled, confirmed, cancelled or offered for
  payment; a grant that already won the claim re-reads it and releases),
  `isStuckGrant` (claim past the stale window),
  `orderAmountCents`. `startPlanOrder` refuses a subscription plan for a kit
  covered by a different plan that has not run out, a same-plan renewal that is
  too early, paused, scheduled to change or (before `0059`) any renewal, and a
  second order while one for the plan is paid or claimed. It also refuses a new
  order once the vendor has created `DAILY_ORDER_LIMIT` (10) in 24 hours,
  while still reusing a payable pending one; event passes are always allowed and are charged the catalog `priceCents`.
- Tests: `close.test.ts` (interrupted closes, races and alert retries),
  `renewal.test.ts`, `service.test.ts`, `store.test.ts` (including the error branch of every query).

`confirmAndGrantOrder(id, { actor, onConfirmed })` returns a
`ReconcileOutcome` or one of five `ConfirmRefusal` codes. Only a
`paid_claimed` order with a PayKit transaction id qualifies. It looks the
payment up in PayKit first and records a mismatch before anything is
confirmed, so a disagreeing order is never confirmed. It then confirms the
payment in PayKit and reconciles to grant. Outcomes:

- `not_confirmable`: the order is missing, not `paid_claimed` (pending,
  expired, cancelled), or has no PayKit transaction id. Nothing changes.
- `already_confirmed`: the order is already `confirmed`. Nothing changes; the
  admin is pointed at Check payment or Retry grant.
- `paykit_not_found`: PayKit has no transaction to confirm. Nothing is granted.
- `mismatch` (a `ReconcileOutcome`, not a `ConfirmRefusal`): PayKit's amount or
  order reference differs from the order. The order stores a `problem`, PayKit
  is not confirmed and nothing is granted.
- `closing` (a `ConfirmRefusal`, checked first): the order is being closed as
  refunded.
- `cancelled` (a `ConfirmRefusal`): PayKit confirmed, but the order was
  cancelled meanwhile. No plan starts; the order is flagged and the founder
  alerted, for a refund or a manual grant.
- Otherwise the reconcile outcome (`granted`, `claimed`, `waiting`,
  `expired`, `unchanged`) after PayKit confirmed.

`onConfirmed` runs once, right after PayKit confirms and before the grant, so
the caller can audit the confirmation even if the grant then fails or throws.
It does not run for `mismatch` or for any refusal but `cancelled`.

Every grant records its actor on the order row (`granted_by` of `cron`,
`return`, `callback` or `admin`, plus `granted_by_admin_id`). `admin_audit` needs an auth
user, so cron, return and callback grants have no row there; admin Check, Confirm payment, Retry grant
Cancel and Close as refunded are audited.

Orders for the retired `starter` plan no longer exist: `0050` moves them to `qkit`, and `orderAmountCents` and `planKits` have no starter branch.

## Parent

[lib](../README.md)
