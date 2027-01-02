# migrations

## Purpose

The ordered, append-only SQL schema history for the `merqo` Postgres schema —
the house hub's own tables (team membership, the kit registry, vendor grants)
plus the shared cross-kit tables every kit reads/writes over HTTP or a
same-database RPC (vendor identity, customers, support messages, feedback,
admin audit). Applied in filename order via the Supabase CLI or the
project's `/supabase-migrate` skill; nothing here is ever edited after
landing — a later migration corrects an earlier one.

## Contents

- `0001_merqo_core.sql` — creates the `merqo` schema and its foundation:
  `merqo_team` (membership), `products` (the kit registry — `slug`,
  `app_url`, `metrics_url`, `metrics_secret`, `status` CHECK'd to
  `live`/`coming_soon`), and `vendor_links` (email-keyed vendor↔kit grants,
  `active`/`waitlist`). RLS default-deny; team access via
  `merqo.is_merqo_team()`.
- `0002_coming_kits.sql` — seeds the `coming_soon` product rows the public
  landing's waitlist form needs to point at (display copy lives in
  `src/lib/kits.ts`; this only backs the FK).
- `0003_vendor_read.sql` — lets a signed-in vendor read their own
  `vendor_links` rows (`/dashboard` kit tiles); hardens the policy to
  case-insensitive email matching.
- `0004_kit_consolidation.sql` — retires `tapkit`/`slotkit`, adds
  `paykit`/`stockkit`/`reachkit`, and gives every kit its own `app_url`;
  carries any `tapkit` waitlist rows onto `paykit` first.
- `0005_vendor_link_sync.sql` — adds `vendor_links.last_verified_at`
  (nullable; NULL = manually granted, non-NULL = last written by
  `syncVendorKits`) for the vendor-membership pull-sync.
- `0006_vendor_link_tier.sql` — adds `vendor_links.plan` (nullable, no
  CHECK — different kits may use different tier vocabularies) for the
  self-serve kit-toggle feature.
- `0007_feedback_and_support.sql` — `merqo.support_messages`: hub-level
  help requests (vendor access/billing/team/catch-all categories), mirroring
  QKit's own table shape.
- `0008_kit_events.sql` — `merqo.kit_events`: a thin cross-kit signal log
  (event + vendor + small payload) so one kit can verify another kit's
  event happened without an HTTP round-trip, since every kit already shares
  one Postgres instance. Not a shared data store — each kit still owns its
  own domain data.
- `0009_vendor_profile.sql` — `merqo.vendor_profile`: the shared stall
  name + social-links identity every kit reads/writes once instead of
  re-onboarding per kit (`get_or_create_vendor_profile`/
  `upsert_vendor_profile` RPCs, wrapped by each kit's own
  `merqo-vendor-profile.ts`).
- `0010_cross_kit_support_messages.sql` — widens `support_messages` into a
  true cross-kit inbox: nullable `kit_slug` (NULL still means "about the
  hub itself") and a shape-only category CHECK, since each kit now owns its
  own category vocabulary at the app layer.
- `0011_vendor_feedback.sql` — `merqo.vendor_feedback`: shared vendor NPS,
  converged from LoopKit/StockKit/PayKit's previously-identical local
  tables. Writes only through `submit_vendor_feedback` (SECURITY DEFINER).
- `0012_service_role_table_grants.sql` — `0001`'s blanket
  `grant all ... to service_role` only covered tables that existed at that
  moment; explicitly (re-)grants every table added since
  (`support_messages`/`kit_events`/`vendor_profile`/`vendor_feedback`) so
  the service client's direct reads/writes on them actually work.
- `0013_fix_loopkit_live_status_and_provision_secret.sql` — LoopKit was
  seeded `coming_soon` in `0004` despite being fully live in `kits.ts`,
  silently excluding it from `listLiveProducts()`-gated sync; flips it to
  `live` and adds the (separate, push-only) `products.provision_secret`
  column.
- `0014_paykit_live_and_needs_setup_status.sql` — same bug for PayKit
  (flips it `live`); also widens `vendor_links.status` to a third value,
  `needs_setup`, for a kit that's identity-provisioned but needs a further
  manual step (PayKit's real PayNow/bank details) before being truly active.
- `0015_vendor_avatars_bucket.sql` — the `vendor-avatars` public Storage
  bucket backing `/profile`'s avatar upload, mirroring QKit's booth-images
  bucket pattern.
- `0016_merqo_dashboard_prefs.sql` — `merqo.dashboard_prefs`: merqo's own
  `/dashboard` tour "seen" state — deliberately not a column on the shared
  `vendor_profile` table, since a vendor may have seen one kit's onboarding
  tour without having seen merqo's own.
- `0017_billing_settings.sql` — `merqo.billing_settings`: a public-read,
  service-role-write-only singleton row backing the cross-kit
  bundle-discount toggle. Dropped by `0036`.
- `0018_customers.sql` — `merqo.customers`: shared cross-kit customer
  identity keyed on `(vendor_id, phone)`, mirroring LoopKit's own proven
  shape — closes the gap where only vendor identity, not customer identity,
  was shared across kits.
- `0019_customer_telegram.sql` — widens `customers` into a Telegram-or-phone
  identity (nullable `phone`, new `telegram_chat_id`/`consent_given_at`/
  `pending_notify_ref`, an "at least one identity" CHECK) and adds
  `telegram_link_tokens`, for merqo's own third Telegram bot (Phase B+D of
  the cross-kit Telegram design, distinct from each kit's now-retired
  per-kit bots).
- `0020_vendor_telegram.sql` — Phase A2: consolidates QKit's and LoopKit's
  own per-kit vendor-alert bots onto merqo's shared bot from `0019`. Adds a
  `kind` column to `telegram_link_tokens` (`customer`/`vendor`) and a new
  `vendor_telegram` table (own-row RLS `select`, service-role-only writes).
- `0021_admin_audit.sql` — `merqo.admin_audit`: the audit trail every
  sibling kit already had but merqo itself lacked — kit-access grant/revoke,
  team add/remove, the bundle-discount toggle, support-message resolution.
  Immutable from day one (service_role gets `select`/`insert` only, no
  `update`/`delete`).
- `0022_stockkit_live.sql` — same bug class as `0013`/`0014`: StockKit was
  still seeded `coming_soon` despite shipping its own full merqo cutover
  (metrics/vendor-status/vendor-provision/vendor-activity endpoints) in the
  same work session as this migration; flips it to `live`.
- `0023_vendor_sync_state.sql` — `merqo.vendor_sync_state` (`email` PK,
  `last_synced_at`): a per-email throttle marker so `syncVendorKits()` skips
  its per-kit HTTP fan-out within a 60s window, now that `/dashboard` is open
  to every signed-in user and re-syncs on every render. Service-role only,
  RLS-on with zero client policies (same shape as `telegram_link_tokens`).
- `0024_legal_acceptances.sql` — `merqo.legal_acceptances`: append-only
  vendor Terms/Privacy/Pilot acceptance record, unique on
  `(vendor_email, doc_type, doc_version)`, with `doc_sha256` proving what
  was actually rendered at acceptance time. Own-email select via
  `legal_acceptances_own_select` (same `is_merqo_team(...)` +
  lower-email-match shape as `vendor_links_own_select`); service_role gets
  the only client-reachable insert grant.
- `0025_clear_customer_consent.sql` — `merqo.clear_customer_consent_by_telegram(bigint)`:
  SECURITY DEFINER RPC the Telegram bot's `/stop` command calls to clear
  `consent_given_at` + any queued `pending_notify_ref` for every
  `merqo.customers` row linked to a chat id (one chat can be linked under
  several vendors; `/stop` opts out of all of them). service_role EXECUTE,
  revoked from PUBLIC — same gate class as the three `0019` functions. A
  no-op for a chat that was never connected.
- `0026_notify_phone_requires_consent.sql` — redefines `0019`'s
  `find_customer_telegram_by_phone` with a `consent_given_at is not null`
  guard on its WHERE clause. Without it, `notify-customer`'s phone lookup
  mode (LoopKit's reward path) still resolved a chat id after the customer
  had `/stop`'d, since `/stop` (`0025`) only nulls `consent_given_at` /
  `pending_notify_ref` and this function never checked the former. Same
  `security definer` / `set search_path = ''` / service-role grant + PUBLIC
  revoke as the `0019` original.
- `0027_legal_acceptances_legal_name.sql` — added
  `legal_acceptances.legal_name` (`not null`): the accepting vendor's typed
  name, already collected by `TermsAcceptanceCheckbox` but previously
  discarded on both write paths.
- `0028_legal_acceptances_drop_legal_name.sql` — drops that same column
  again: a typed legal name added friction to a plain ToS/Privacy
  clickwrap for no real evidentiary gain over the existing (vendor_email,
  auth_uid, doc_type, doc_version, ip, user_agent, timestamp) record.
  Safe to drop outright (not just nullable) — no real vendor has accepted
  anything on any kit yet.
- `0029_founder_telegram_alerts.sql` — an AFTER INSERT trigger on
  `support_messages`/`vendor_feedback`/`feedback` that pings a single
  fixed founder Telegram chat via `pg_net` (`net.http_post` to the Bot
  API) on every new row, regardless of which of the 6 kits' write paths
  (direct RPC or merqo's own RLS-gated insert) landed it — the one
  central place all of them funnel through. The bot token and chat id are
  read from Supabase Vault (`vault.decrypted_secrets`, enabled here for
  the first time in this codebase) rather than this file or an env var,
  so no secret is ever checked into git; `merqo.notify_founder_telegram()`
  no-ops (never raises) when either secret is unset, same convention as
  `src/lib/telegram.ts`'s own missing-token no-op. See `../../docs/DEPLOY.md`
  for the one-time Vault setup this migration alone doesn't perform.

- `0030_vendor_avatars_bucket_limits.sql` — caps public avatar uploads at 5 MB
  and restricts MIME types to JPEG, PNG and WebP; browser resizing alone does
  not constrain direct Storage requests.
- `0031_metric_emitter_service_only.sql` — limits metric emission to the trusted
  service role so browser callers cannot fabricate cross-kit events.
- `0032_vendor_profile_partial_updates.sql` — adds scoped partial profile updates
  and closes anonymous access to profile writes.
- `0033_vendor_profile_reader_permissions.sql` — restricts profile creation to
  the owner or trusted service while preserving authenticated profile reads.
- `0034_private_customer_and_notification_helpers.sql` — restricts customer
  synchronization to trusted service and owner-trigger paths, makes founder
  notification helpers owner-only, and grants the admin service the missing
  billing singleton read/update permissions.
- `0035_fk_indexes.sql`: indexes every foreign key column the Supabase advisor flagged as unindexed (`admin_audit.admin_id`, `feedback.user_id`, `support_messages.user_id`, `telegram_link_tokens.vendor_id`, `vendor_feedback.vendor_id`, `vendor_links.product_slug`).
- `0036_pricing_catalog.sql`: drops `billing_settings` and adds `plans` (seeded ladder, All-Access bundle and Event Pass; public read of active rows), `subscriptions` (locked price and kit snapshot, `founder` flag with a race-safe cap of 20 founders, one active row per vendor and plan) and `billing_credits`. Writes are service-role only; vendors read their own rows.
- `0037_retention_purges.sql`: SECURITY DEFINER purge functions with no client execute grant, scheduled daily by `pg_cron`. They delete `telegram_link_tokens` one day after expiry, null `legal_acceptances.ip` after 12 months, and delete `support_messages` and `feedback` after 24 months.
- `0038_entitlements.sql`: adds `event_passes` (a vendor's prepaid event window, its own table so metering fields can follow), `subscription_requests` (vendor-raised upgrade/downgrade/cancel asks, one pending per vendor), `entitlement_sync` (last push of each vendor's entitlement to each kit; team-read only) and the service-role-only `user_id_for_email` helper. Writes are service-role only; vendors read their own passes and requests. Apply after `0036`.
- `0039_entitlement_sync_error_kind.sql`: adds a nullable, checked `last_error_kind` column to `entitlement_sync` so the admin page can show why a push failed. Existing RLS and grants cover it. Apply after `0038`.
- `0040_marketing_consents.sql`: adds `marketing_consents` (email, the wording shown, `consented_at`, nullable `withdrawn_at`), one row per address that ticked the general-updates box on `/waitlist`. RLS on with no policies; service role gets select, insert and update. Withdrawal is an operator SQL update (snippet in the migration header). Apply after `0039`.
- `0041_rate_limit.sql`: adds `rate_limit_hits` (fixed-window counters, no client grants) and the service-role-only `rate_limit_hit(key, limit, window)` function behind `src/lib/rate-limit.ts`. About 1% of calls sweep windows older than a day. Apply after `0040`.
- `0042_printkit_push_only.sql`: widens `products.status` to allow `push_only` and seeds a PrintKit row with that status. PrintKit receives entitlement pushes (`listEntitlementTargets()`) but is not grantable and stays out of `listLiveProducts()`. Set its `app_url` and `provision_secret` per database afterwards (see `docs/DEPLOY.md`). Apply after `0041`.
- `0043_event_pass_settle.sql`: adds `settled_cups`, `settled_cents`, `settled_at` and `settled_by` to `event_passes`, a `settled` status, and a CHECK tying those fields to that status. Records the offline top-up collected after a pass ends; RLS and grants unchanged. Apply after `0042`.
- `0044_pricing_v3_catalog.sql`: starter 1490 with `{qkit,paykit}`, QKit 1990 with `{qkit,printkit,paykit}`; LoopKit, StockKit and all_access set inactive (rows kept). Existing subscriptions keep their locked price and kit snapshot. Replaces `enforce_founder_cap()` so founders need a `qkit` or `all_access` plan, and the trigger now also fires on `plan_slug`. Apply after `0043`.
- `0046_trials.sql`: adds `trials` (30-day Pro trial from first QKit order; blocked, overridden and ended rows are kept) and `trial_checks`, team-read RLS, and service-role-only `start_trial`, `set_trial_uen`, `override_trial`, `trial_entitled`, `trial_already_used` and `trial_candidates`. Apply after `0045`.
- `0047_subscription_pauses.sql`: adds `subscription_pauses` (team-read RLS), a nullable `subscriptions.scheduled_plan_slug` for downgrades that wait for renewal, and service-role-only `pause_subscription` (advisory lock per vendor, no overlaps, at most 92 paused days in any rolling 365, extends `current_period_end` and a founder row's `founder_until`, refuses starts after the period end and subscriptions past grace) and `end_pause`. It also replaces `trial_candidates` and `start_trial` so a vendor who ever held a subscription never gets a trial. Apply after `0046`.
- `0048_payments_revenue_cap.sql`: adds `payments` (team-read RLS, service-role writes), nullable `billing_config.revenue_cap_cents` and `revenue_window_start`, and service-role-only `revenue_total` and `recent_payments`. Apply after `0047`.
- `0049_plan_orders.sql`: adds `plan_orders` (a vendor's order for a plan paid by PayNow through PayKit; amount copied from `plans`, status `pending` to `granted`, own-or-team read RLS, service-role writes) records who granted it (`granted_by`, `granted_by_admin_id`) and any PayKit mismatch (`problem`), and a unique index allowing one `pending` order per vendor and plan. Used only while `PLAN_ORDERS_ENABLED=true`. Apply after `0048`.
- `0050_pricing_2027_catalog.sql`: adds `plans.founder_monthly_cents` (QKit 1490), sets QKit monthly 1990, makes the Event Pass flat (`min_cents = cap_cents = 1400`, `per_cup_cents = 0`, 3 days, new `plans_event_pass_flat` CHECK), moves `starter` subscriptions, scheduled plans, plan orders and subscription requests to `qkit` (a vendor's duplicate active Starter is folded into their Pro row, keeping the lower locked price and founder status; a duplicate pending order is cancelled), sets all three kits on every active Pro row, deletes the `starter` plan and drops it from the `kind` CHECK. Otherwise locked prices are untouched. Apply after `0049`.
- `0051_drop_legacy_event_pass.sql`: drops `plans.per_cup_cents` and `plans.cap_cents`, renames `plans.min_cents` to `price_cents` and replaces the Event Pass CHECKs with `plans_event_pass_terms` (event_pass rows carry `price_cents` and `duration_days`, every other kind carries neither). Apply right after the matching merqo deploy: the rename breaks code that still reads `min_cents`.
- `0045_founder_numbers_billing_config.sql`: adds `founder_numbers` (badge #01 to #20 keyed by number, assigned by trigger, backfilled by earliest founder row; erasing an account nulls `vendor_id` and retires the number) and the one-row `billing_config` (`billing_opens_at`), both team-read only. `enforce_founder_cap()` now also refuses a new founder vendor 60 days after billing opens. Adds `founder_spots_left()` for the public waitlist counter. Apply after `0044`.

## Connectivity

Applied via the Supabase CLI (`supabase db push`/`db reset`, or the
project's `/supabase-migrate` skill) against the local or hosted Postgres
instance configured in `../config.toml`. `src/lib/products.ts`'s
`listLiveProducts()` is gated on `products.status = 'live'` — a kit seeded
`coming_soon` (the bug `0013`/`0014`/`0022` each independently fixed) is
silently excluded from vendor sync, provisioning, metrics, and activity
pulls even once its own app-side endpoints exist. `src/lib/types.ts` mirrors
the resulting schema by hand and must be kept in sync after any migration
lands.

## Parent

See the repo root [README.md](../../README.md) for the full repo layout.

- `0052_plan_orders_interval_founder.sql`: adds `plan_orders.interval` (`month` or `year`, default `month`) and `plan_orders.founder` (default false), both set server-side, and widens the one-pending-order unique index to vendor, plan and interval. Apply after `0051`, before the matching merqo deploy: the code selects both columns.
- `0053_customer_connect_status_rpc.sql`: adds `merqo.customer_telegram_connected(uuid, text)`, a read-only SECURITY DEFINER boolean (service_role only) that `customer-connect-status` calls, because `merqo.customers` has no table grants. Apply before deploying the matching route change; it never clears `pending_notify_ref`.
- `0054_drop_founder_pg_net_alerts.sql`: drops the `0029` founder-alert triggers and functions (`merqo.notify_founder_telegram` and the three `trg_notify_founder_*`). They sent the bot token through `pg_net`, whose queue tables are readable by PUBLIC. Founder alerts now come from the app (`src/lib/founder-alert.ts`). Vault secrets are left in place for the owner to delete after rotating the token.
- `0055_trial_end_reminder.sql`: adds `trials.reminder_sent_at` and `merqo.trials_due_reminder(from, to)` (SECURITY DEFINER, service_role only) that lists live trials ending in a window with no reminder claimed and no active paid subscription. Apply before deploying the matching cron change.
- `0056_cancel_at_period_end.sql`: adds `subscriptions.cancel_at_period_end` (default false). A cancel sets it and the row stays `active` until `current_period_end`; a refund-end or plan switch still sets `status = 'canceled'`. Apply before deploying the matching merqo change: the code selects the column.
- `0057_trial_paynow_mobile.sql`: adds `trials.paynow_mobile` (partial index) and replaces `merqo.trial_already_used` and `merqo.start_trial` so a trial is also blocked by a matching PayNow mobile (new `p_paynow_mobile` param, default null, so callers with the old four named args keep working). No backfill: mobile blocking only applies against trials started after 0057. Also recreates `set_trial_uen` so the UEN re-check uses the stored mobile. Not re-runnable: it drops the old signatures. Apply on staging then prod before deploying the code that passes `p_paynow_mobile`.
- `0058_kit_short_names.sql`: renames `merqo.products.name` to the short kit names (QKit, LoopKit, ShopKit, PayKit, StockKit, ReachKit, PrintKit) so admin dropdowns carry no em dashes. Re-runnable. Apply on staging before merging, then prod at promotion after 0056 and 0057.
- `0059_paynow_renewal.sql`: adds `plan_orders.period_start` (nullable) and replaces `merqo.enforce_founder_cap()` so updating a row that is already the vendor's founder row skips the offer and cap checks (the plan check stays). Apply by hand on staging before testing renewals, then prod at promotion. It also replaces the per-interval pending index with one per vendor and plan and adds two unique indexes on `period_start`. It stops with a message and changes nothing if two pending orders exist for one vendor and plan (query in the message), runs in one transaction and is safe to run again. Until it is applied, first purchases work as before and a renewal is refused before payment.
- `0060_plan_renewal_reminder.sql`: adds `subscriptions.renewal_reminded_period_end` and `merqo.plan_renewals_due(from, to)` (SECURITY DEFINER, service_role only). Re-runnable, one transaction. The app skips renewal reminders until it is applied.
- `0061_plan_order_income.sql`: allows `plan_orders.granted_by = 'callback'`, adds `payments.plan_order_id` (unique) and a trigger that records one `payments` row when an order becomes `granted` (dated in Singapore time, reference the PayKit transaction id). No backfill. Re-runnable, one transaction. The app runs without it, but set `PAYKIT_CALLBACK_SECRET` only after applying it (see `docs/DEPLOY.md`). Do not also record a granted plan order by hand on the billing page.
