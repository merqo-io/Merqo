# plan-orders return (api)

## Purpose

The return URL paykit sends a vendor back to after paying a plan order. 404s
unless `PLAN_ORDERS_ENABLED=true`.

## Contents

- `route.ts`: `GET`. Redirects to `/login` when signed out; otherwise
  reconciles only the signed-in vendor's open orders with actor `return`
  (a failure is logged, never shown) and redirects to `/dashboard?plan_order=1`.
  The URL is built from `PLAN_ORDERS_RETURN_ORIGIN`, which must match the origin
  registered for the "merqo" kit in paykit.
- `route.test.ts`: flag, signed-out, reconcile and failure behaviour.

## Parent

[plan-orders](../README.md)
