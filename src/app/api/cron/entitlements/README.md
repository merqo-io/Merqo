# entitlements

## Purpose

Daily Vercel cron that re-sends the entitlements a kit missed. Scheduled at
03:00 UTC in `vercel.json`, after the trial sweep and plan order reconcile.

## Contents

- `route.ts`: `GET`. Rejects with 401 unless the `Authorization` header equals
  `Bearer ${CRON_SECRET}` (constant-time compare; an unset secret rejects
  everything). Otherwise runs `reconcileEntitlements()` from
  `src/lib/entitlements/reconcile.ts` and returns
  `{ checked, pushed, failed, remaining }`. 500 when the vendor list cannot be
  read. `maxDuration` is 60 s; no new vendor is started after 40 s, and the rest
  are counted in `remaining` for the next run.
- `route.test.ts`: auth, summary and failure handling.

`checked` and `remaining` count vendors. `pushed` counts kit pushes that were
accepted; `failed` counts kit pushes that failed plus vendors that could not be
processed. A kit with no URL or secret counts as neither.

## Parent

[cron](../README.md)
