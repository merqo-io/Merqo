# admin/plan-orders

## Purpose

Team-only list of vendor PayNow plan orders. Gated by the admin layout's
`requireMerqoTeam()`; returns 404 unless `PLAN_ORDERS_ENABLED=true`.

## Contents

- `page.tsx`: `PlanOrdersPage` (`revalidate = 0`), the latest 50 orders with
  vendor email, plan, amount, status, grant reference and who granted it.
  Shows orders that are paid but whose grant did not finish (confirmed, claim
  set, no grant reference) and orders paykit disagreed on (`problem`).
- `order-buttons.tsx`: "Check payment", "Confirm payment" (paid-claimed orders,
  behind an "I received it" step), "Retry grant" (stuck orders) and
  Cancel for open orders.
- `actions.ts`: `checkPlanOrderAction` (reconcile with paykit, grants once
  confirmed), `confirmPlanOrderAction` (confirms the claimed payment in paykit,
  then grants; the only way a vendor PayNow order completes), `retryPlanOrderGrantAction` (only once the claim is past the 10 minute stale window)
  and `cancelPlanOrderAction` (unpaid orders only; refused when paykit shows
  the order paid or claimed). All are audited.
- `actions.test.ts`: flag-off refusal and the audited paths.
- `order-buttons.dom.test.tsx`: check, retry and cancel buttons and the error they show.

## Parent

[admin](../README.md)

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`.
