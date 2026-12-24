# vendor-connect-status

## Purpose

A kit asks whether a vendor has connected Telegram, so it can show a
connected state before relying on `../notify-vendor/`. Read-only.

## Contents

- `route.ts`: `POST(request)`. Guarded by `guardBearerRoute`. Body (Zod):
  `{ vendor_id: uuid }`; `400` on a bad body. Reads `merqo.vendor_telegram`
  by `vendor_id` with the service client. Returns
  `200 { ok: true, linked: boolean }` and never the chat id. `500` on a
  database error.
- `route.test.ts`: covers 401, bad body, linked true/false, the query and
  the 500 path.

## Connectivity

For kits that call `notify-vendor`. Reads the rows written by
`../../telegram/webhook/route.ts`.

## Parent

[merqo](../README.md)
