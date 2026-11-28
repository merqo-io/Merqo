# plan-orders

## Purpose

A vendor pays for any active `merqo.plans` row by the owner's PayNow through
paykit; the hub grants the plan once paykit shows the payment confirmed. The
amount always comes from the catalog (copied onto the order at creation), and
the whole feature is off unless `PLAN_ORDERS_ENABLED` is exactly `true`.

## Contents

- `flag.ts`: `planOrdersEnabled()`.
- `store.ts`: `merqo.plan_orders` reads and writes (migration `0049`).
  `listOwnOrders` uses the session client so RLS scopes it to the vendor; the
  rest use the service client. `transition` and `claimGrant` are conditional
  updates, so concurrent runs cannot double-apply. `reclaimStaleGrant` takes
  over a claim with no `grant_ref` after a dead run, and
  `findMintedEventPass` finds a pass that run already minted. `listOpenOrders`
  keeps orders that expired in the last 30 days so a late payment is granted.
- `service.ts`: `startPlanOrder` (reuse or create the pending order, replay the
  paykit checkout keyed by the order id, return the pay URL), `reconcileOrder`
  (paykit status to order status; the run that wins `claimGrant` grants through
  `grantSubscription` or `mintEventPass`, records `grant_ref`, then pushes
  entitlements; a failed grant releases the claim for the next run; a claim
  with no recorded grant older than 10 minutes is reclaimed, and a retry
  reuses an event pass already minted, so one payment never grants twice;
  pending orders older than 7 days expire but are still looked up, so a late
  payment grants; a paykit answer whose amount or order reference differs is
  refused and stored in `problem`), `reconcileOpenOrders` (cron, return URL),
  `cancelOrder` (asks paykit first and refuses a paid or claimed order),
  `orderAmountCents`. `startPlanOrder` refuses a subscription plan for a kit
  the vendor already has an active plan for; event passes are always allowed.
- Tests: `service.test.ts`, `store.test.ts`.

Every grant records its actor on the order row (`granted_by` of `cron`,
`return` or `admin`, plus `granted_by_admin_id`). `admin_audit` needs an auth
user, so cron and return grants have no row there; admin Check, Retry grant
and Cancel are audited.

## Parent

[lib](../README.md)
