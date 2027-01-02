# api

## Purpose

Route-handler API endpoints — the surface other systems (a sibling kit,
Telegram's own servers) hit over HTTP, as opposed to server actions used by
merqo's own pages.

## Contents

- `merqo/` — bearer-secret endpoints `qkit` and `loopkit` call INTO merqo
  to run the customer Telegram-connect flow. The first kit → merqo HTTP
  direction in this codebase — every other cross-kit call (metrics pull,
  vendor-provision) flows merqo → kit; see its own README.
- `health/` — public `GET /api/health` liveness probe; no data access.
- `cron/trials/` — Vercel cron `GET /api/cron/trials`, gated by
  `Authorization: Bearer ${CRON_SECRET}`; runs the daily free-trial sweep.
- `cron/plan-orders/` — Vercel cron `GET /api/cron/plan-orders` (same bearer),
  reconciles open PayNow plan orders; 404 unless `PLAN_ORDERS_ENABLED=true`.
- `cron/entitlements/` — Vercel cron `GET /api/cron/entitlements` (same bearer),
  re-sends failed, changed and never-sent kit entitlements.
- `plan-orders/return/` — where PayKit's pay page sends a vendor back; checks
  that vendor's open orders, then redirects to `/dashboard`. 404 when the flag is off.
- `paykit/payment-status/` — where PayKit reports that a plan payment was
  claimed, undone, declined or confirmed; see its own README.
- `plans/` — bearer-gated `GET /api/plans` plan catalog for kit
  plan pages; see its own README.
- `telegram/` — merqo's shared Telegram bot webhook (`webhook/route.ts`),
  serving customers and vendors after the per-kit bots were retired; see its
  own README.

## Connectivity

`merqo/` is machine-to-machine, secured by a shared-secret
`Authorization: Bearer <MERQO_CUSTOMER_SECRET>` header checked with a
constant-time comparison (`@/lib/customer-notify-auth`'s
`customerNotifySecretOk`) — this is merqo's first time being the
_receiving_ side of a bearer-authenticated call, mirroring the
`provisionBearerOk`-style guard each kit already implements for inbound
calls FROM merqo, now in the opposite direction.
`telegram/webhook` is authenticated differently — a constant-time
comparison of Telegram's own `X-Telegram-Bot-Api-Secret-Token` header
against `TELEGRAM_WEBHOOK_SECRET`, registered one-time via Telegram's
`setWebhook` API (see `docs/DEPLOY.md`), not a bearer header merqo issues
itself.

## Parent

[app](../README.md)
