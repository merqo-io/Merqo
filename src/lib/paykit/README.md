# PayKit

## Purpose

Server-only client for PayKit's kit API, used to take a vendor's plan payment
by the owner's PayNow. Reads `PAYKIT_URL`, `PAYKIT_KIT_SECRET` and
`PAYKIT_OWNER_VENDOR_ID` at call time; a missing one throws `PaykitError`.

## Behaviour

Creating a checkout is idempotent on the order reference and names the owner's
vendor as seller; confirming one is idempotent too. `unclaimCheckout` withdraws
a claim and returns the status PayKit is left in (a confirmed payment stays
confirmed); `paykitReviewUrl` is the seller's review page for one payment, `null` when
`PAYKIT_URL` is unset or malformed. A missing checkout reads as
`null`, not an error. A lookup carries `amount_cents` and `order_ref` so callers
can cross-check them. Responses are Zod-checked; a timeout or bad shape raises
`PaykitError`.

A callback from PayKit is only a hint, so callers look the status up here.
`paykitCallbackAuthorized` checks its `PAYKIT_CALLBACK_SECRET` bearer in
constant time and is false while the secret is unset.

## Parent

[lib](../README.md)
