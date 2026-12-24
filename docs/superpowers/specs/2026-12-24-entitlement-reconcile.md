# Entitlement delivery heals itself

## Problems

- A failed push is recorded in `merqo.entitlement_sync` (`last_status` =
  `failed`) and only an admin ever retries it. A vendor who paid while a kit was
  down stays on Free there.
- `valid_until` is the paid period end, and kits treat the tier as free after
  it. The hub promises a 7-day grace for hand-collected (`admin_manual`) plans
  but never pushes it, so kits cut the vendor off on day 0.

## Research

- Retry with backoff and jitter, idempotent receiver, periodic reconcile:
  <https://hookdeck.com/outpost/guides/outbound-webhook-retry-best-practices>,
  <https://www.svix.com/resources/webhook-best-practices/retries/>
- Vercel Hobby crons run once a day:
  <https://vercel.com/docs/cron-jobs/usage-and-pricing>

## Behaviour

### Grace in `valid_until`

- For a subscription entitled to grace (`admin_manual`, not
  `cancelAtPeriodEnd`, active phase), `valid_until` includes the grace week from
  the start.
- Founder benefits end at the same grace-inclusive instant, still capped by
  `founder_until`.
- Cancelled, card, trial and event pass sources are unchanged.
- Hub screens keep showing the real period end.
- The first run after deploy re-sends every `admin_manual` vendor once, because
  `valid_until` changed. This is intended.

### Immediate retry

One retry after a short jittered delay for a network error, 429 or 5xx, with the
same payload and `issued_at`. Never for another 4xx or an unconfigured kit. All
five kits treat a repeated `issued_at` as a no-op answered with 200, so the
retry is safe. Kits only compare `valid_until` with the current time and never
show it.

### Daily reconcile

A cron route guarded by `CRON_SECRET`, the same way as the trials cron. For each
vendor with an `entitlement_sync` row or an active subscription, derive and push
only the kits whose `last_status` is `failed`, whose stored payload differs from
the derived one ignoring `issued_at`, or that have no row. Failed first, small
concurrency, stops at a time budget and reports
`{checked, pushed, failed, remaining}`. One vendor's error never stops the rest.

### Hub sync

The vendor's own hub sync (already limited to once a minute) re-pushes their
failed kits without delaying the page.

### Unknown vendor (404)

Every kit answers 404 `unknown_vendor` when the email has no account there. The
result is still recorded, but neither the daily job nor hub sync retries it
while the derived payload is unchanged. A kit that has newly become active in
`vendor_links` while its sync row is a 404 is pushed on hub sync; that covers a
vendor who signs up on the kit's own site, which nothing else pushes to.

## Out of scope

No migration.
