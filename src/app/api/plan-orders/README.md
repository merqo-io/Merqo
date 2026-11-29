# plan-orders (api)

## Purpose

The vendor-facing HTTP edge of PayNow plan orders. Everything here 404s unless
`PLAN_ORDERS_ENABLED=true`.

## Contents

- `return/route.ts`: `GET`, the return URL given to paykit. Reconciles the
  signed-in vendor's open orders and redirects to `/dashboard?plan_order=1`
  (to `/login` when signed out).
- `return/route.test.ts`: flag, signed-out and reconcile behaviour.

## Parent

[api](../README.md)
