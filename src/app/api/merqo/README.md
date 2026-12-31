# merqo

## Purpose

Bearer-secret endpoints `qkit` and `loopkit` call INTO merqo to run the
Telegram-connect flows: the customer flow (Phase B+D of
`docs/superpowers/specs/2026-08-16-customer-telegram-connect-design.md`)
and the vendor activity-alert flow (Phase A2 of
`docs/superpowers/specs/2026-08-16-vendor-telegram-connect-design.md`,
which consolidated each kit's own separate per-kit vendor-alert bot onto
this same shared bot). The first kit → merqo HTTP direction in this
codebase — every existing cross-kit call (metrics pull, vendor-provision)
flows merqo → kit; this is the reverse. `legal-accept`/`legal-status`
extend this same kit → merqo direction to all 5 kits (not just
QKit/LoopKit), for the legal-acceptance gate rather than Telegram.

## Contents

- `customer-connect-token/` — mints a short-lived Telegram deep-link token
  for one customer-facing event; see its own README.
- `customer-connect-status/` — read-only `{ connected }` check for a
  customer's pending Telegram connect; see its own README.
- `notify-customer/` — fires a Telegram notification for a customer who's
  already connected, once the underlying event happens; see its own
  README.
- `vendor-connect-token/` — mints a standing Telegram deep-link token for
  a vendor's own activity alerts; see its own README.
- `vendor-connect-status/` — read-only `{ ok, linked }` check for whether a
  vendor has connected Telegram; see its own README.
- `notify-vendor/` — fires a Telegram notification for a vendor who's
  already connected, once the underlying event happens; see its own
  README.
- `notify-founder/` — sends the founder a Telegram alert for a help
  request or feedback a kit has already stored through its RPC; see its
  own README.
- `legal-accept/` — records a vendor's legal-acceptance in
  `merqo.legal_acceptances`, called by each kit's own accept flow; see
  its own README.
- `legal-status/` — returns the latest accepted version per doc type for
  an email, so a kit's own acceptance gate knows whether to fire; see its
  own README.

## Connectivity

The Telegram and legal routes are gated by `@/lib/customer-notify-auth`'s
`customerNotifySecretOk` — a constant-time comparison of
`Authorization: Bearer <MERQO_CUSTOMER_SECRET>`, the SAME shared secret
value known by merqo and every participating kit (not a per-kit-unique
key system; the name predates the vendor-facing routes — see that file's
own doc comment). `customer-connect-token`/`vendor-connect-token` write
`merqo.telegram_link_tokens` (discriminated by its `kind` column),
resolved by `../telegram/webhook/route.ts`'s `/start` handler.
`notify-customer` reads `merqo.customers` (via the
`claim_customer_by_notify_ref`/`find_customer_telegram_by_phone` RPCs);
`notify-vendor` and `vendor-connect-status` read `merqo.vendor_telegram`
directly. Both notify routes
(and `notify-founder`, which sends to the env founder chat and reads no table)
call `@/lib/telegram`'s `sendTelegramMessage`, `notify-vendor` through
`@/lib/vendor-telegram`.

## Parent

[api](../README.md)

Every bearer route except legal-status goes through guardBearerRoute (src/lib/bearer-guard.ts): a per-IP cap of 300 per minute, then the secret check, with rejected 401s logged without the secret. legal-status is unmetered because kits call it on every gated render.

`input-bounds.test.ts` covers the length caps across the kit routes: over-cap 400s, exactly-at-cap acceptance, QKit's `qkit:<uuid>` `notify_ref` shape and `legal-accept`'s `user_agent` truncation.
