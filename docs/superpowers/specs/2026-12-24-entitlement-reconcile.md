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
only the kits that:

- have no row,
- have a stored payload differing from the derived one, ignoring `issued_at`,
- are `failed` (for a 404, see below), or
- are `skipped` (the kit was unconfigured). A still-unconfigured kit is not
  counted as a failure.

Small concurrency, stops at a time budget and reports
`{checked, pushed, failed, unknown, skipped, remaining}`. One vendor's error
never stops the rest. The cron logs these counts, as an error when `failed`,
`skipped` or `remaining` is above 0.

Order: vendors with a retryable failure, then vendors with no row, then the
rest, each group least recently attempted first, so attempted vendors move back
and a failure that never clears cannot hold the front of the queue.

Once a kit fails with a network error, 429 or 5xx (after its retry), the run
makes no further pushes to it and counts them as `skipped`; other kits carry on.
A failure on a row that had not failed before stops the kit at once. A row that
was already failing may be one vendor's own problem, so it takes three such
failures in a row, without an accepted push between them.

### Hub sync

The vendor's own hub sync (already limited to once a minute) re-pushes their
failed kits without delaying the page.

### Unknown vendor (404)

Every kit answers 404 `unknown_vendor` when the email has no account there, and
a kit without the route answers 404 too. The result is recorded and counted as
`unknown`, not `failed`, does not count as retryable for ordering and never
stops calls to a kit.

- The daily job retries an unchanged 404 only while the payload gives the vendor
  more than a free account: a paid tier, founder benefits or a current or coming
  event pass. This covers PrintKit (push-only, so it has no `vendor_links` row),
  a hub sync whose deferred push was lost, and a route that was missing.
- Hub sync retries a 404 only when the payload changed, or the kit has newly
  become active in `vendor_links`. The latter covers a vendor who signs up on the
  kit's own site.

### Ordering of writes

A push never overwrites the record, or the `vendor_links.plan` mirror, of a push
with a later `issued_at`. `entitlement_sync.last_attempt_at` holds the pushed
payload's `issued_at`, so the database compares instants.

## Out of scope

No migration.
