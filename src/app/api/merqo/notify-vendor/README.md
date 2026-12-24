# notify-vendor

## Purpose

A kit calls this once its own vendor-facing event happens (order placed
for QKit, reward redeemed for LoopKit) to fire a Telegram notification to
that vendor — the Phase A2 replacement for each kit's own now-retired
per-kit vendor-alert bot. A valid call is always answered `200` — the calling
kit's own event must never fail because a vendor never connected.

## Contents

- `route.ts` — `POST(request)`. `401`s without a valid
  `customerNotifySecretOk` bearer. Body (Zod):
  `{ vendor_id, message, button? }`. `button` is `{ text, url }` with an
  https URL on `merqo.io` or a subdomain and no userinfo
  (`@/lib/merqo-button`); anything else is a `400`.
  Simpler than `../notify-customer/`: one lookup key (`vendor_id`), no
  dual mode, nothing to clear (a vendor's link is a standing connection,
  not a single-use ref). Looks up `merqo.vendor_telegram` by `vendor_id`
  directly (a plain `.select()` — that table grants `service_role` a
  direct table read, no RPC indirection needed) and sends via
  `@/lib/telegram`'s `sendTelegramMessage`.
- Response: `{ ok: true, sent: boolean, reason? }`. `sent` is what
  `sendTelegramMessage` returned (`true` means Telegram accepted the
  message). `reason` is present only when `sent` is `false`:
  `not_linked` (no row for the vendor), `lookup_failed` (the database read
  failed) or `rejected` (the send returned `false`, whatever the cause).
- `route.test.ts` — mocks `@/lib/customer-notify-auth`, `@/lib/telegram`'s
  `sendTelegramMessage`, and `@/lib/supabase/server`'s
  `createServiceClient`; covers the 401 path, malformed-body 400, `sent`
  true, each `reason`, and accepted and refused buttons.

## Connectivity

Called by a kit's own event-handling code (QKit's `placeOrder`, LoopKit's
`redeemAction`), fire-and-forget — same never-blocks-the-real-action rule
as every other Telegram integration point in this ecosystem. Reads
`merqo.vendor_telegram` rows written by `../../telegram/webhook/route.ts`.

## Parent

[merqo](../README.md)

Guarded by guardBearerRoute. message is capped at 4096 characters, Telegram's own limit.
