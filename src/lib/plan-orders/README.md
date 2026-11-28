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
  updates, so concurrent runs cannot double-apply.
- `service.ts`: `startPlanOrder` (reuse or create the pending order, replay the
  paykit checkout keyed by the order id, return the pay URL), `reconcileOrder`
  (paykit status to order status; the run that wins `claimGrant` grants through
  `grantSubscription` or `mintEventPass`, records `grant_ref`, then pushes
  entitlements; a failed grant releases the claim for the next run; pending
  orders older than 7 days expire), `reconcileOpenOrders` (cron, return URL),
  `cancelOrder`, `orderAmountCents`.
- Tests: `service.test.ts`, `store.test.ts`.

A cron or return-URL grant has no admin actor, so it writes no `admin_audit`
row; the order row (`status`, `confirmed_at`, `granted_at`, `grant_ref`) is the
record. Admin "Check payment" and Cancel are audited.

## Parent

[lib](../README.md)
