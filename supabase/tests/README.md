# Database tests

Run the rollback-only pgTAP suites with `supabase test db` against local Supabase. They check database authorization and integrity, which mocked application tests cannot establish. CI's database job applies migrations before running them.

- `rls.test.sql`: table RLS, vendor/team isolation, restricted grants, uniqueness, Telegram consent RPCs, absence of the dropped founder triggers (`0054`), and avatar bucket limits.
- `metric-emitter.test.sql`: service-only metric emission and trusted trigger access.
- `vendor-profile-partial-updates.test.sql`: owner-scoped atomic partial profile writes.
- `vendor-profile-reader-permissions.test.sql`: owner/service profile creation and permitted existing reads.
- `private-helper-acl.test.sql`: private customer synchronization, owner-trigger continuity, and the dropped founder helper.
- `pricing-catalog.test.sql`: the plan catalog as of `0051` (prices, kit lists, off-sale plans, flat Event Pass `price_cents`, founder price, no starter), plan and subscription CHECKs, the 20-founder cap and the founder floor (a founder needs a `qkit` or `all_access` plan), one active subscription per vendor and plan, and RLS/grants on plans, subscriptions and billing credits.
- `trials.test.sql`: `0057` PayNow mobile match (second vendor blocked, null never matches, UEN via the sweep path, execute denied to vendors); `0055` trial-end reminder window, paid-subscriber exclusion (including an active subscription set to cancel at period end, until that period ends) and claim marker; `0046` idempotent start, blocked on email and PayNow/UEN match, UEN re-check, admin override with a required reason, expiry falling back to no entitlement, the sweep candidates and limit, and RLS/execute grants.
- `revenue-ledger.test.sql`: `0048` null cap and window by default, amount and method checks, the total and recent-payments functions, vendor erasure keeping payments, and team-only RLS and execute grants.
- `billing-lifecycle.test.sql`: `0056` `cancel_at_period_end` column and its false default; `0047` pause that extends the period, overlap, past and empty rejections, the 92-day cap (boundary, aging out, following the vendor across a plan change), early end, founder window extension, pauses after the period end or past grace, trial candidate and `start_trial` exclusion of vendors with a subscription, and RLS/execute grants.
- `plan-renewal-reminder.test.sql`: `0060` `plan_renewals_due` skip rules (including a pending cancel request), the column, no second reminder for one period, execute and write denied to vendors.
- `plan-order-income.test.sql`: `0061` one income row per granted order (fields,
  Singapore day, admin or none, no second row after a regrant), the `callback`
  actor and execute denied on the trigger function.
- `plan-orders.test.sql`: `0059` partial unique indexes: one pending order per vendor and plan, one confirmed order with a period start, and no shared period start.
- `founder-numbers.test.sql`: `0045` founder numbering (lowest free, kept for good), backfill order, the close date refusing new founders while existing founder rows still renew (`0059`), `founder_spots_left()` and RLS/grants on `founder_numbers` and `billing_config`.
- `retention-purges.test.sql`: `0037` purge functions delete or null only rows past retention and are not executable by anon or authenticated.
- `entitlements.test.sql`: `0038` event pass, request and push-log CHECKs (including `0039`'s `last_error_kind`), one pending request per vendor, `user_id_for_email` access, and RLS/grants (vendors read their own passes and requests, only the team reads the push log), plus `0043`'s settled-status and settle-field CHECK.
- `db-hygiene.test.sql`: `0035` foreign key indexes, RLS on every table, and `admin_audit` access (no anon access, team-only reads, no client writes). It also covers `0040` `marketing_consents` (RLS on, no policies, no anon or authenticated writes, service role insert and update).
- `rate-limit.test.sql`: the `0041` limiter allows up to the limit, counts rejected hits, keeps keys independent, rejects non-positive limits, and is executable by `service_role` only.

Data migrations that need pre-migration rows live in `supabase/migration-checks/` (not run by `supabase test db`, which sees only the final schema): `run-0050.sh` applies `0001`..`0049` in a rolled-back transaction on a local Supabase container, seeds Starter subscriptions, orders and requests, applies `0050` and asserts the folded rows, locked price, founder flag and kit lists.

The latest prepared migrations and fixtures still need local database execution; their presence is not a passing runtime result. Keep fixed pgTAP plans aligned with assertion counts; focused suites using `no_plan()` report their count automatically.

[Repository README](../../README.md)

`pricing-catalog.test.sql` also asserts no `merqo.products.name` contains an em dash (migration 0058).
