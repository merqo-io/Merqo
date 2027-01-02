# Data model

Rehomed from AGENTS.md; the summary there points here.

One shared Supabase project, schema per kit. merqo owns `merqo.*`:
`merqo_team` (team membership, managed on `/admin/team`), `products` (kit registry +
per-product `metrics_secret`, surfaced on `/dashboard`; status `live`, `coming_soon` or
`push_only` — PrintKit (`0042`) only receives entitlement pushes and is excluded from
`listLiveProducts()` and the admin grant list), `vendor_links`
(vendor↔kit, email-keyed, waitlist/active — granted/revoked on `/admin/vendors`),
`vendor_sync_state` (`0023`, per-email kit-sync throttle marker, service-role only).
RLS default-deny; team-membership via `merqo.is_merqo_team()`. `products` +
`vendor_links` are read/written via the **service-role client** (server-only) so
the `metrics_secret` never reaches a browser.

**2027 pricing (0050):** `plans` carries Free S$0,
Pro (slug `qkit`) 1990 a month (annual is 10 x monthly, derived in code) and the
flat Event Pass. `plans.founder_monthly_cents` (QKit only, 1490; annual 14900 via
x10) is the Founders price; the offer is capped at 20 vendors and closes 60 days
after `billing_config.billing_opens_at` (set on `/admin/billing`). The Event Pass row is flat: `price_cents = 1400`,
`duration_days = 3`, enforced by `plans_event_pass_terms` (event_pass rows carry both, other kinds neither).
`starter` is retired: its subscriptions, scheduled plans and orders moved to
`qkit` (a duplicate active or pending row is cancelled instead), the plan row is
deleted and the `kind` CHECK no longer allows it. merqo never emits a `starter`
entitlement tier.

**Event pass settle (0043):** `event_passes` gained nullable `settled_cups`,
`settled_cents`, `settled_at` and `settled_by` (FK to `auth.users`, indexed) and a
`settled` status. A CHECK keeps the four settle fields all set when status is
`settled` and all null otherwise. merqo charges nobody: after a pass ends the team
collects the top-up offline, then "Mark settled" re-reads the pass window's cups
from QKit (`GET /api/merqo/event-pass-usage`, bearer `metrics_secret`) and stores
cups and the top-up (`eventPassTopUpCents`: the flat pass price minus `prepaid_cents`, floored at 0).
RLS and grants are unchanged.

**Free trial (0046):** `trials` holds one row per vendor (`vendor_id` unique, nullable, `on delete set null`
so an erased account still counts as having used a trial). A trial is 30 days of Pro from the vendor's first
QKit order (`first_order_at`), not from sign-up. `status` is `active`, `blocked`, `overridden` or `ended`;
an expired trial is read as Free by `deriveEntitlements`, no sweep flips it. `email_normalized` (lowercase,
`+tag` dropped, Gmail dots dropped; done in `src/lib/entitlements/trial.ts`) and `paynow_uen` are indexed
but deliberately not unique: `start_trial()` inserts `blocked` when another non-blocked row shares either
value, and keeps the row as the record. `set_trial_uen()` re-runs that match and blocks a running trial;
`override_trial()` starts a fresh 30 days with a required reason. `trial_candidates()` feeds the daily
cron (least recently checked first, using `trial_checks`). RLS is on, the team reads, and every write goes
through service-role-only functions. Trials are not subscriptions: nothing is charged.

**Grace, pauses and plan changes (0047):** grace is computed on read, not stored: an active `admin_manual`
subscription keeps its plan for 7 days after `current_period_end`, and the admin renew action ends it.
`subscription_pauses` holds one row per pause (`ends_on` exclusive). `pause_subscription()` takes a per-vendor
advisory lock, rejects overlaps and any pause that takes the vendor past 92 paused days in a rolling 365
(counted per vendor, so a plan change does not reset it), then moves `current_period_end` out by the paused
days; `end_pause()` gives unused days back. A running pause grants nothing and the vendor falls back to a
trial or Free. `subscriptions.scheduled_plan_slug` holds a downgrade that applies when the admin renews;
an upgrade ends the old row and inserts a new one on the same period and billing date. Founder rows
are not changed through this path. Pro-rata leaves paused days out of both the days in the period and
the days left. A pause must start on or before `current_period_end` and is refused once the subscription
is past grace; the status check happens inside the row lock. A pause on a founder row moves
`founder_until` out by the paused days and `end_pause()` takes them back; founder benefits follow the
plan, so they continue through grace and are off only while paused. `0047` also replaces
`trial_candidates()` and `start_trial()`: a vendor who ever had a subscription row, in any status or
source, is not a candidate and `start_trial()` returns `ineligible` without writing a trial.

**Payments ledger and revenue cap (0048):** `merqo.payments` holds the PayNow and bank transfers the team
records by hand (integer `amount_cents` above 0, `received_on`, `method`, optional `reference` and `note`).
`vendor_id`, `subscription_id` and `recorded_by` become null if their rows go, so the ledger survives an
erased account. RLS is team-read; writes go through the service role. `billing_config.revenue_cap_cents`
and `revenue_window_start` are null until the owner enters them in `/admin/billing`; with no window start
the total counts from 1 January of the Singapore year. `revenue_total(date)` and `recent_payments(int)`
are service-role-only. The cap is a value the owner types in, never part of code or seed data.

**Plan orders (0049, 0052):** `plan_orders` holds a vendor's PayNow order for a plan. `amount_cents`, `interval` (`month` or `year`) and `founder` are decided server-side at creation and never taken from the client; vendors have select only, writes are service role. A kit or bundle order costs the plan's monthly price, or ten times it for a year; a founder order uses `founder_monthly_cents` the same way. The unique pending index is per vendor and plan (`0059`). At grant the order's interval and founder flag go to `grantSubscription`; if the founder offer filled or closed in between, the vendor is granted as a non-founder at the amount paid and `problem` records it.

**Plan order income (0061):** an order becoming `granted` inserts one `payments` row by trigger (`payments.plan_order_id` is unique), and `granted_by` may also be `callback`, a grant made by PayKit's payment callback.

**Renewal by PayNow (0059):** a plan collected by hand stays `active` after its period ends, so renewal is decided by phase, not status. An order may renew the same plan in its last 7 days, in grace or after it ends, at the founder price for an existing founder. `plan_orders.period_start` is fixed on the order before the grant (first write wins), so a retry writes the same period. It is the old period end while the plan has not run out, else the time of the grant, and also becomes `renewal_anchor`. Partial unique indexes allow one pending order per vendor and plan, one confirmed order with a `period_start`, and no two orders with the same `period_start`. A payment on a cancelled order is recorded in `problem` and never granted.

**Renewal reminder (0060):** `subscriptions.renewal_reminded_period_end` holds the period end the vendor was
last emailed about, so each paid period gets one reminder and a renewed one is due again with no reset. Only the
service role writes it. `plan_renewals_due(from, to)` (service role only, joins `auth.users` for the email)
lists active `admin_manual` kit and bundle subscriptions ending in the window that are not cancelling, not
changing plan, not already paid or claimed paid, without a pending cancel request, and not covered for longer by another plan. The app then applies
`renewalState`, which drops paused plans and holds the email until an order would be accepted.

**Stuck and refunded orders:** a paid order that is not granted carries a `problem` starting `not granted: ` (one founder alert when it first gets it; removed by the grant). A founder alert that did not send leaves ` (alert not sent)` on the `problem` and is retried. An admin who has refunded a confirmed order, or one with a PayKit mismatch, closes it: `problem` `closing as refunded` while in progress (never granted), then `cancelled`, `problem` `closed as refunded`, `period_start` cleared. A vendor may create at most 10 orders in 24 hours.

**Founder numbers and billing open date (0045):** `founder_numbers` (`number` PK 1 to 20, nullable unique
`vendor_id` to `auth.users` with `on delete set null`, `assigned_at`) holds the founding merchant badge
(#01 to #20). A trigger on `subscriptions` gives a vendor the lowest free number the first
time they get a founder row; numbers are kept after `founder_until` passes and after an account is erased (the row stays with a null `vendor_id`, so the number is retired and never reused) and existing
founders were backfilled by earliest founder `created_at`. `billing_config` is a one-row
table (`id` boolean PK) whose `billing_opens_at` is set on `/admin/billing`; once now is
past it plus 60 days, `enforce_founder_cap()` refuses a new founder vendor (existing
founders can still be updated, and since `0059` renewing an existing founder row skips the offer and cap checks). `founder_spots_left()` (security definer, executable by
anon and authenticated) returns 0 when closed by date, else 20 minus the numbers held or retired (an erased founder does not free a spot),
and nothing else. Both tables are team-read only through RLS; writes go through the
service role or the trigger.

**Customer Telegram identity (0019, 2026-08-16):** `customers` (0018) was widened
— surrogate `id` PK, `phone` now nullable, plus `telegram_chat_id`/
`consent_given_at`/`pending_notify_ref` and a `customers_identity_check`
constraint (phone or telegram_chat_id, not neither) — so a customer can connect
via Telegram alone, with no phone number. RLS enabled, zero policies, no
table-level grant to anyone: every access path is a SECURITY DEFINER RPC —
`upsert_customer` (0018, phone-keyed), plus three new ones (`upsert_customer_telegram`,
`claim_customer_by_notify_ref`, `find_customer_telegram_by_phone`), all
`service_role`-only with `EXECUTE` explicitly revoked from `PUBLIC` (none of
the three has an in-body caller check the way `upsert_vendor_profile` does —
the HTTP-layer bearer check below is the only gate). `telegram_link_tokens`
(0019, widened by 0020's `kind` column) is RLS-enabled, zero client policies,
`service_role`-only, same shape as every other `*_link_tokens` table in this
ecosystem.

**Vendor Telegram connect, Phase A2 (0020, 2026-08-16):** consolidates QKit's
and LoopKit's own separate per-kit vendor-alert bots onto this same shared
bot — see the master doc's "Phase A2" section for why this supersedes Phase
A. `telegram_link_tokens` gets a `kind` column (`'customer'` default-backfilled
for every pre-0019 row, or `'vendor'`; `notify_ref`/`kit_slug` now nullable —
a standing vendor link has no single order to scope to) so the webhook's
`/start` handler can resolve either kind. New `vendor_telegram` table
(`vendor_id` PK — the shared `auth.users.id` every kit already keys on, no
widened-identity substrate needed here unlike `customers` above): RLS
enabled, own-row `select` policy (`vendor_id = (select auth.uid())`) plus a
table-level `select` grant to `authenticated`, no client write grant — every
write goes through the service-role client (the webhook route on link, the
profile page's `disconnectVendorTelegram` action). No migration path for an
already-linked vendor — private Telegram chat IDs identify the user, but
that user must initiate contact with each bot before it can message them.
Vendors linked to QKit's/LoopKit's retired bots reconnect to merqo's bot
via `/profile`, establishing its permission to send alerts.

**kit → merqo HTTP (new direction, 2026-08-16):** every other cross-kit call in
this codebase flows merqo → kit (metrics pull, vendor-provision). The customer
Telegram-connect flow was the first exception, and Phase A2's vendor pair
followed the same shape — QKit and LoopKit call INTO merqo, gated by
`customerNotifySecretOk` (`src/lib/customer-notify-auth.ts`), a
constant-time check of `Authorization: Bearer <MERQO_CUSTOMER_SECRET>` — one
shared-secret value known by merqo and every participating kit, same simple
pattern `MERQO_METRICS_SECRET` already uses in the opposite direction. See
`docs/superpowers/specs/2026-08-16-customer-telegram-connect-design.md` and
`docs/superpowers/specs/2026-08-16-vendor-telegram-connect-design.md`.

## Parent

[docs](README.md)
