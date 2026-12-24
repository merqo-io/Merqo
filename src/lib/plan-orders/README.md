# plan-orders

## Purpose

A vendor pays for any active `merqo.plans` row by the owner's PayNow through
PayKit; the hub grants the plan once PayKit shows the payment confirmed. The
amount always comes from the catalog (copied onto the order at creation), and
the whole feature is off unless `PLAN_ORDERS_ENABLED` is exactly `true`.

## Contents

- `flag.ts`: `planOrdersEnabled()`.
- `renewal.ts`: `renewalState(subs, planSlug, nowMs)` says whether a vendor can
  pay again for a plan (`none` for a first purchase, `contact` when paused or
  scheduled to change, `early` more than `RENEW_WINDOW_DAYS` before the end,
  then `due`, `grace`, `ended`) and `renewalStart` gives when the paid period
  begins. Shared by the service and the dashboard section.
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
  `replacePeriodStart` moves it for the claim holder only.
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
  founder alert, and is never granted.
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
  refused and stored in `problem`; a founder order whose offer filled or closed before the grant is granted as a non-founder at the paid amount and flagged in `problem`), `confirmAndGrantOrder` (admin; see below),
  `reconcileOpenOrders` (cron, return URL),
  `cancelOrder` (asks PayKit first and refuses a paid or claimed order),
  `isStuckGrant` (claim past the stale window),
  `orderAmountCents`. `startPlanOrder` refuses a subscription plan for a kit
  covered by a different plan that has not run out, a same-plan renewal that is
  too early, paused, scheduled to change or (before `0059`) any renewal, and a
  second order while one for the plan is paid or claimed; event passes are always allowed and are charged the catalog `priceCents`.
- Tests: `renewal.test.ts`, `service.test.ts`, `store.test.ts` (including the error branch of every query).

`confirmAndGrantOrder(id, { actor, onConfirmed })` returns a
`ReconcileOutcome` or one of three `ConfirmRefusal` codes. Only a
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
- Otherwise the reconcile outcome (`granted`, `claimed`, `waiting`,
  `expired`, `unchanged`) after PayKit confirmed.

`onConfirmed` runs once, right after PayKit confirms and before the grant, so
the caller can audit the confirmation even if the grant then fails or throws.
It does not run for any refusal or `mismatch`.

Every grant records its actor on the order row (`granted_by` of `cron`,
`return` or `admin`, plus `granted_by_admin_id`). `admin_audit` needs an auth
user, so cron and return grants have no row there; admin Check, Confirm payment, Retry grant
and Cancel are audited.

Orders for the retired `starter` plan no longer exist: `0050` moves them to `qkit`, and `orderAmountCents` and `planKits` have no starter branch.

## Parent

[lib](../README.md)
