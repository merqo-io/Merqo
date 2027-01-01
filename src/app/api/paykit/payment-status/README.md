# payment-status

## Purpose

PayKit's callback for plan payments. The body is only a hint: the order's
status is looked up in PayKit before anything changes.

## Contents

- `route.ts`: `POST` with `Authorization: Bearer <PAYKIT_CALLBACK_SECRET>` and
  `{ order_ref }`. 404 while `PLAN_ORDERS_ENABLED` is off or for an unknown
  order, 429 over the per-IP limit, 401 on a bad bearer, 400 on a bad body, 503
  when PayKit or the database fails so PayKit retries, else 200 with no order
  data.
- `route.test.ts`: one case per response.

## Parent

[paykit](../README.md)
