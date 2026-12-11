# notify-founder

## Purpose

A kit calls this after its own successful `submit_support_message` or
`submit_vendor_feedback` RPC so the founder still gets a Telegram alert now
that the pg_net triggers are dropped (migration 0054). The route inserts
nothing and never takes a destination: the chat is always
`MERQO_FOUNDER_TELEGRAM_CHAT_ID`.

## Contents

- `route.ts` — `POST(request)`. Gated by `guardBearerRoute`. Body (Zod
  discriminated union on `kind`): `support` is `{ kit_slug, category, body }`,
  `feedback` is `{ kit_slug, nps, message? }`. Builds the alert with
  `@/lib/founder-alert` and sends through `notifyFounder`. `400` on an invalid
  body, `200 { ok: true, sent }` once validated (`sent` is false when the
  founder chat id is unset or the send failed).
- `route.test.ts` — covers the 401, malformed and invalid bodies, both kinds'
  message text, a caller-supplied `chat_id` being ignored, and the unset chat
  id still returning 200.

## Connectivity

Called by kits after their RPC. Sends through `@/lib/telegram`. Contract for
kit authors: `docs/TELEGRAM.md`.

## Parent

[merqo](../README.md)

Guarded by guardBearerRoute. kit_slug and category are capped at 64 characters, body and message at 3000, so the alert fits Telegram's 4096 limit.
