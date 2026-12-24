# entitlements

## Purpose

Daily Vercel cron that re-sends the entitlements a kit missed. Scheduled at
03:00 UTC in `vercel.json`, after the trial sweep and plan order reconcile.

## Contents

- `route.ts`: `GET`. Rejects with 401 unless the `Authorization` header equals
  `Bearer ${CRON_SECRET}` (constant-time compare; an unset secret rejects
  everything). Otherwise runs `reconcileEntitlements()` from
  `src/lib/entitlements/reconcile.ts` and returns
  `{ checked, pushed, failed, unknown, skipped, remaining }`, which it also
  logs (counts only; `console.error` when `failed`, `skipped` or `remaining` is
  above 0, else `console.warn`). 500 when the vendor list cannot be read. `maxDuration` is 60 s; no
  new vendor is started after 40 s, and the rest are counted in `remaining` for
  the next run.
- `route.test.ts`: auth, summary, logging and failure handling.

`checked` and `remaining` count vendors. The others count kit pushes: `pushed`
accepted, `failed` failed (plus vendors that could not be processed), `unknown`
answered 404, `skipped` not attempted because the kit was failing in that run. A
kit with no URL or secret counts as none of these.

## Parent

[cron](../README.md)
