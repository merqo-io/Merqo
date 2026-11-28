# admin/plan-orders

## Purpose

Team-only list of vendor PayNow plan orders. Gated by the admin layout's
`requireMerqoTeam()`; returns 404 unless `PLAN_ORDERS_ENABLED=true`.

## Contents

- `page.tsx`: `PlanOrdersPage` (`revalidate = 0`), the latest 50 orders with
  vendor email, plan, amount, status and grant reference.
- `order-buttons.tsx`: "Check payment" and Cancel for open orders.
- `actions.ts`: `checkPlanOrderAction` (reconcile with paykit, grants once
  confirmed) and `cancelPlanOrderAction` (unpaid orders only). Both are
  audited.
- `actions.test.ts`: flag-off refusal and the audited paths.

## Parent

[admin](../README.md)
