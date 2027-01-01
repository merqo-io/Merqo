# PayKit

## Purpose

Server-only client for PayKit's kit API, used to take a vendor's plan payment
by the owner's PayNow. Reads `PAYKIT_URL`, `PAYKIT_KIT_SECRET` and
`PAYKIT_OWNER_VENDOR_ID` at call time; a missing one throws `PaykitError`.

## Contents

- `client.ts`: `createCheckout` (POST `/api/v1/checkout`, idempotent on the
  order reference, seller is the owner's vendor) `confirmCheckout` (POST `/api/v1/checkout/{id}/confirm`, idempotent, `null` on 404) and `lookupCheckout` (GET by
  order reference, `null` on 404; the answer carries `amount_cents` and
  `order_ref` so callers can cross-check them). Responses are Zod-checked; a timeout or bad
  shape raises `PaykitError`. A callback from PayKit is only a hint, so callers
  look the status up here.
- `callback-auth.ts`: `paykitCallbackAuthorized`, the constant-time check of
  the `PAYKIT_CALLBACK_SECRET` bearer on PayKit's payment callback; false while
  the secret is unset.
- `client.test.ts`: request shape, auth header, 404 and error handling.

## Parent

[lib](../README.md)
