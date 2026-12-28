# entitlements

## Purpose

merqo is the source of truth for what each vendor may use in each kit. This
folder derives that from `merqo.subscriptions` and `merqo.event_passes`, stores
the admin-side changes, and pushes the result to every live and `push_only` kit. Nothing here
charges anyone; prices and payment stay manual until billing exists.

## Contents

- `contract.ts`: `entitlementPayloadSchema` (zod), the `EntitlementPayload`
  type and `entitlementResponseSchema`. The wire contract below; kits copy it. The tier enum lives inside the schema; there is no separate `EntitlementTier` type, and `store.ts` keeps `SyncErrorKind` module-private. `loadEmailsWithSyncRow(kitSlug)` returns the lowercased emails of vendors whose sync row for one kit grants access (`syncRowGrantsAccess` in `sync-access.ts`: not free, not skipped; paged read plus a capped auth lookup); tenant health uses it to find PrintKit vendors, who have no grant row.
- `contract.test.ts`: tier rules per kit, date formats, response shape.
- `derive.ts`: `deriveEntitlements()`, pure. Takes a vendor's subscriptions and
  event passes, the plan catalog, the live kit slugs and `now`; returns one
  entitlement per push target (`listEntitlementTargets()`: live and `push_only`). Kit tier is the highest across all active sources.
- `derive.test.ts`: free default, each plan, QKit and off-sale plans, never a starter tier, All Access,
  founder active vs expired, event pass running/upcoming/expired, overlapping
  sources, canceled and lapsed subscriptions, kits that are not live.
- `lifecycle.ts`, `lifecycle.test.ts`, `derive-lifecycle.test.ts`, `derive-founder.test.ts`, `store-lifecycle.test.ts`: the billing lifecycle, all computed on read. `subscriptionPhase` says active, grace (7 days after `current_period_end`, `admin_manual` rows only, never for `cancel_at_period_end` rows), paused or expired; a cancel keeps the row `active` with `cancel_at_period_end` set so it expires at `current_period_end`, while `endSubscriptionNow` (plan switch, refund) sets `status = 'canceled'`; `derive.ts` grants nothing while paused or expired and keeps the plan in grace. `prorateUpgradeCents` and `quotePlanChange` price a mid-period upgrade (difference x days left / days in period, to cents). `vendorStatusLine` is the vendor-facing text. `store.ts` adds the pause and plan-change writes.
- `trial.ts`, `trial.test.ts`: `normalizeEmail` (lowercase, trim, drop `+tag`, Gmail dots), `normalizePaynowUen`, `normalizePaynowMobile`, `isTrialLive`, `trialDaysLeft`, `TRIAL_DAYS` and the 25-lookup cap `TRIAL_LOOKUPS_PER_RUN`.
- `trial-store.ts`: service-client reads and the `merqo.trials` functions (start with UEN and PayNow mobile, UEN, override, sweep candidates). `derive.ts` treats a live trial as Pro only when no paid subscription is active, and an expired one as Free on read. `push.ts` loads it.
- `trial-start.ts`, `trial-start.test.ts`: `checkFirstOrderAndStart` reads QKit's `firstOrderAt` and starts the trial (no `firstOrderAt`, no trial; `lastActivityAt` is never a fallback), then reads PayKit's PayNow ID so a repeat trial under a new email is blocked by UEN or mobile (an admin-typed UEN wins; PayKit down or without the field falls back to email and admin UEN); `runTrialSweep` is the daily batch, sequential and capped.
- `trial-reminder.ts`, `trial-reminder.test.ts`: `runTrialReminders` emails vendors whose trial ends in 1 to 3 days, claiming `reminder_sent_at` before the send and releasing it if the send fails; skips when Resend env is unset. `trial-store.ts` holds `loadTrialsDueReminder`, `claimTrialReminder` and `releaseTrialReminder`.
- `periods.ts`: `addMonths`, `periodEnd`, `founderUntil` (UTC calendar months,
  month-end clamped). `periods.test.ts` covers them.
- `renewal-reminder.ts`, `renewal-reminder.test.ts`: `runRenewalReminders` emails vendors once per paid period when `renewalState` says the plan can be renewed, claiming the period end first and releasing it if the send fails; a no-op with one warning while `0060` is not applied.
- `renewal-reminder-store.ts`, `renewal-reminder-store.test.ts`: `plan_renewals_due` plus the claim and release updates on `subscriptions.renewal_reminded_period_end`.
- `subscription-close.ts`: (`grantSubscription` runs `closeLapsedCancellations` first so a lapsed cancel-scheduled row is not reused; `clearFounder` renews a founder row as a normal one) `cancelSubscription` (sets `cancel_at_period_end`, false on a repeat cancel), `endSubscriptionNow` (sets `status = 'canceled'`), `closeReplacedSubscription` (closes the plan an upgrade replaces and cancels the new row again if the old one stays open; after an error it re-reads the old row, keeps the upgrade if it is closed, and leaves both rows and logs them if it cannot be read) and `closeLapsedCancellations` (the daily cron flips cancelled rows past their period end to `canceled`), re-exported from `store.ts`; covered by `store.test.ts` and `store-lifecycle.test.ts`. The store loaders already report such a row as `canceled` in the gap before the sweep.
- `founder-pricing.ts`, `founder-pricing.test.ts`: `founderPricingFor` / `loadFounderPricing` say whether a grant prices as a new Founders spot, a founder renewal (own active founder plan, no free spot needed) or not at all.
- `store.ts`: service-client reads and writes for subscriptions, event passes,
  push state and the founder count (`FOUNDER_CAP` 20). `mintEventPass` takes an
  optional `id` so plan orders can fix a pass id before minting and find the
  same pass again after a crash. The founder cap is
  enforced by a database trigger; `grantSubscription` turns its `23514` into
  `FounderCapError` and the closed-offer `23514` into `FounderClosedError`; `loadFounderNumber` reads a vendor's kept badge number from `merqo.founder_numbers`. `findVendorId` maps an email to the auth id through the
  service-only `user_id_for_email` function. `settleEventPass` records the
  offline settle (cups, top-up cents, who and when) and only matches a still
  active pass. `store.test.ts` covers it.
- `founder.ts`: `FOUNDER_PLANS` (the plans a founder may hold, mirroring `merqo.enforce_founder_cap`, shared by the admin grant and plan orders), `formatFounderNumber` (`#01`), `founderCloseDate` (billing open
  date plus 60 days) and `founderClosedByDate`. `founder.test.ts` covers them.
- `founder-offer.ts`, `founder-offer.test.ts`: `loadFounderOffer(nowMs)` combines the cap and the date window into one offer (spots left, close date, open). Shared by `/admin/billing` and the `/api/plans` catalog `founders` field. Server-only.
- `billing-config.ts`: team-gated reads and writes of the one-row
  `merqo.billing_config` (`billing_opens_at`, `revenue_cap_cents`,
  `revenue_window_start`), used by `/admin/billing`.
- `revenue.ts`: pure integer-cent helpers: `capSummary` (status at 80% and 100%),
  `dollarsToCents` (whole or two-decimal dollars only, delegating to the shared parser), `windowStart` (1 January of the Singapore year by default).
  `revenue.test.ts` covers them.
- `ledger.ts`: service-client reads and writes of `merqo.payments` and the
  `revenue_total` and `recent_payments` functions. `ledger.test.ts` covers it.
- `founder-spots.ts`: `getFounderSpotsLeft()` reads `merqo.founder_spots_left()`
  with the publishable key, cached for 300 seconds, and returns null on any
  failure (a failed read is never cached). Used by the public waitlist.
- `push.ts`: `pushKitEntitlement()` posts one payload with the kit's
  `provision_secret`; `syncVendorEntitlements()` derives, pushes to every live
  and `push_only` kit (PrintKit; or `opts.kits`), records each result in `merqo.entitlement_sync` and
  mirrors the derived tier into `vendor_links.plan`. `mirrorDerivedPlans()`
  rewrites that mirror without pushing, run by the dashboard sync so legacy
  kit-reported values and lapsed subscriptions are corrected. Neither throws: a 404
  (kit has no route yet), a timeout or a network error is recorded as `failed`,
  a kit with no `app_url` or secret as `skipped`. A failure also stores its
  kind (`last_error_kind`: network, http, parse, schema) so the admin page can
  tell a missing route from an unparseable reply. A network error, 429 or 5xx is
  retried once after a short jittered delay with the same body.
  `deriveVendorPushes()` and `pushAndRecord()` are the two halves of a sync. A
  record or plan mirror from a later `issued_at` is never overwritten;
  `last_attempt_at` holds the pushed `issued_at`.
  `push.test.ts` covers it.
- `reconcile.ts`: re-sends what a kit is behind on. `reconcileEntitlements()`
  (daily cron) covers every vendor with an `entitlement_sync` row or an active
  subscription and pushes kits that failed, were skipped, differ from the derived
  payload (ignoring `issued_at`) or have no row, within a time budget and least
  recently attempted first; a kit that is down is left alone for the rest of the
  run. `resyncFailedKits()` (hub sync) re-pushes one vendor's failed kits. An
  unchanged 404 is retried daily only while the payload grants more than free,
  and by hub sync only when the vendor has just joined the kit.
  `reconcile.test.ts` covers both.

## Entitlement contract

`POST {kit.app_url}/api/merqo/entitlement` with
`Authorization: Bearer {products.provision_secret}` (the kit checks its
`MERQO_PROVISION_SECRET`, as it does for `vendor-provision`). One call per kit
per vendor, JSON body:

```json
{
  "email": "vendor@example.com",
  "kit": "qkit",
  "tier": "qkit",
  "founder": true,
  "stats_window": "90d",
  "event_pass": {
    "starts_at": "2026-12-01T00:00:00.000Z",
    "ends_at": "2026-12-03T00:00:00.000Z"
  },
  "valid_until": "2027-06-01T00:00:00.000Z",
  "issued_at": "2026-11-02T08:00:00.000Z"
}
```

- `tier`: `qkit` takes `free | qkit`; every other kit takes `free | paid`.
  merqo never emits `starter` (the plan is retired). Plans switched off in the catalog still entitle existing
  subscriptions. PrintKit is `paid` when the QKit tier is `qkit` (QKit plan,
  All Access or an active founder).
- `founder`: true only while a founder subscription is active and inside its
  12-month founder window and paid period. The benefits (All Access) arrive as
  `tier`, so a kit never computes them.
- `stats_window`: `24h` for free; `90d` when the vendor has the full
  QKit tier (QKit plan, All Access, founder). Same value on every kit.
- `event_pass`: the running pass, else the soonest upcoming one, only on QKit,
  PrintKit and PayKit; `null` otherwise. While `now` is inside the window the
  vendor gets QKit core, PrintKit labels and PayKit for it, even though `tier`
  stays as derived. It is not folded into `tier`; the kit applies the window
  itself (and its stats depth is the pass window). Passes start at Singapore
  midnight (UTC+8).
- `valid_until`: when the tier lapses unless pushed again; `null` for free.
  Kits MUST enforce `valid_until` and the `event_pass` window themselves
  (treat the tier as `free` once `valid_until` has passed): a lapse takes effect
  without a fresh push. For an `admin_manual` plan that is not set to cancel it
  is the end of the 7-day grace week, not the period end, which hub screens
  keep showing.
- `issued_at`: ISO timestamp; a kit ignores a payload older than the last one
  it applied.
- A kit answers `200` with `{ "ok": true }`. Any other answer is recorded as
  failed; the daily reconcile and the vendor's hub sync send it again, and the
  admin can press Re-push.

Subscriptions count while `status` is `active` and `current_period_end` is in
the future, plus the 7-day grace week for admin-collected (`admin_manual`)
ones. There is no renewal job: a renewal is a re-grant.

## Parent

[lib](../README.md)
