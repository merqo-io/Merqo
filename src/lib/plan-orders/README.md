# plan-orders

## Purpose

A vendor pays for any active `merqo.plans` row by the owner's PayNow through
PayKit; the hub grants the plan once PayKit shows the payment confirmed. The
amount always comes from the catalog (copied onto the order at creation), and
the whole feature is off unless `PLAN_ORDERS_ENABLED` is exactly `true`.

## Contents

- `flag.ts`: `planOrdersEnabled()`.
- `store.ts`: `merqo.plan_orders` reads and writes (migration `0049`).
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
  `listActiveHoldings` (service role, filtered by `vendor_id`) returns the
  still-running event passes and active subscriptions behind a vendor's granted
  orders' `grant_ref`s, for the vendor hub's "active until" copy.
- `service.ts`: `orderAmountCents(plan, interval, founder)` (the only place an
  order amount is computed: monthly, or `annualCents` for a year, from the
  founder price when `founder`), `founderEligible` (plan in `FOUNDER_PLANS`,
  offer open with spots left, vendor not already a founder),
  `startPlanOrder` (reuse or create the pending order, replay the
  PayKit checkout keyed by the order id, return the pay URL), `reconcileOrder`
  (PayKit status to order status; the run that wins `claimGrant` grants through
  `grantSubscription` or `mintEventPass`, records `grant_ref`, then pushes
  entitlements; a failed grant releases the claim for the next run; a claim
  older than 10 minutes that never finished is reclaimed, and a retry reuses
  the reserved event pass id, minting only when that row is missing, so one
  payment never grants twice; the vendor's kit overlap is re-checked at grant
  time and a grant that now overlaps is refused with a `problem`;
  pending orders older than 7 days expire but are still looked up, so a late
  payment grants; a PayKit answer whose amount or order reference differs is
  refused and stored in `problem`; a founder order whose offer filled or closed before the grant is granted as a non-founder at the paid amount and flagged in `problem`), `confirmAndGrantOrder` (admin; see below),
  `reconcileOpenOrders` (cron, return URL),
  `cancelOrder` (asks PayKit first and refuses a paid or claimed order),
  `isStuckGrant` (claim past the stale window),
  `orderAmountCents`. `startPlanOrder` refuses a subscription plan for a kit
  the vendor already has an active plan for; event passes are always allowed and are charged the catalog `priceCents`.
- Tests: `service.test.ts`, `store.test.ts` (including the error branch of every query).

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
