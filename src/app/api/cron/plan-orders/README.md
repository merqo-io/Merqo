# plan-orders (cron)

## Purpose

Daily Vercel cron that checks open PayNow plan orders with PayKit, grants the
confirmed ones and expires those older than 7 days. The same run flags a
payment on a recently cancelled order for an admin. Scheduled at 02:30 UTC in
`vercel.json`.

## Contents

- `route.ts`: `GET`. 404 unless `PLAN_ORDERS_ENABLED=true`; then 401 unless
  `Authorization` equals `Bearer ${CRON_SECRET}` (constant-time compare); then
  `reconcileOpenOrders()` and its counts.
- `route.test.ts`: flag, auth and error handling.

## Parent

[cron](../README.md)
