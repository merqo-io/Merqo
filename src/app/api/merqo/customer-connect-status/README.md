# customer-connect-status

## Purpose

A kit asks whether a customer has finished the Telegram connect round for a
`notify_ref`, so its "Alert me" UI can show a connected state. Read-only.

## Contents

- `route.ts` — `POST(request)`. Guarded by `guardBearerRoute`. Body (Zod):
  `{ vendor_id: uuid, notify_ref }`; `400` on a bad body. Calls the
  `merqo.customer_telegram_connected` RPC (migration `0053`; `customers` has
  no table grants) for a row with that vendor and `pending_notify_ref` and a
  non-null `telegram_chat_id`. Returns `200 { connected: boolean }` and
  nothing else (no chat id, no customer data). It never calls
  `claim_customer_by_notify_ref`, so the ref survives for the later
  `notify-customer` alert. `500` on a database error.
- `route.test.ts` — covers 401, bad body, connected true/false, the RPC
  arguments, that the claim RPC is never called, and the 500 path.

## Connectivity

Called by QKit's `src/lib/merqo/customer-notify.ts`. `notify_ref` is cleared
once `notify-customer` claims it, so `connected` is only meaningful before
the ready alert is sent.

Free-form strings are capped: `notify_ref` at 128 characters
(`KIT_ROUTE_MAX` in `src/lib/kit-route-limits.ts`); longer values get a 400.

## Parent

[merqo](../README.md)
