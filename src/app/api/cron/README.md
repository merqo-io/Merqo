# cron

## Purpose

Scheduled endpoints that Vercel Cron calls. Each is declared in `vercel.json`
and rejects any request without `Authorization: Bearer ${CRON_SECRET}`.

## Contents

- `trials/`: the daily free-trial sweep; see its own README.
- `plan-orders/`: the daily PayNow plan order reconcile (`route.ts`,
  `route.test.ts`). 404 unless `PLAN_ORDERS_ENABLED=true`, then the same bearer
  check as `trials/`. Scheduled at 02:30 UTC in `vercel.json`.
- `entitlements/`: the daily entitlement reconcile; see its own README.

## Parent

[api](../README.md)
