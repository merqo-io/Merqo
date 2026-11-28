# admin/plan-orders

## Purpose

Team-only list of vendor PayNow plan orders. Gated by the admin layout's
`requireMerqoTeam()`; returns 404 unless `PLAN_ORDERS_ENABLED=true`.

## Contents

- `page.tsx`: `PlanOrdersPage` (`revalidate = 0`), the latest 50 orders with
  vendor email, plan, amount, status, grant reference and who granted it.
  Shows orders that are paid but whose grant did not finish (confirmed, claim
  set, no grant reference) and orders paykit disagreed on (`problem`).
- `order-buttons.tsx`: "Check payment", "Retry grant" (stuck orders) and
  Cancel for open orders.
- `actions.ts`: `checkPlanOrderAction` (reconcile with paykit, grants once
  confirmed), `retryPlanOrderGrantAction` (takes over a stuck claim at once)
  and `cancelPlanOrderAction` (unpaid orders only; refused when paykit shows
  the order paid or claimed). All are audited.
- `actions.test.ts`: flag-off refusal and the audited paths.

## Parent

[admin](../README.md)
