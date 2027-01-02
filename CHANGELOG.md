# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A Telegram alert to the founder when a vendor marks a plan payment as paid, and a row for it at the top of the admin Overview. A granted plan order is recorded as income automatically. Apply migration `0061`, then set `PAYKIT_CALLBACK_SECRET` and PayKit's callback URL (see `docs/DEPLOY.md`).
- Staff can reject a claimed plan payment that never arrived, and open it in PayKit from the Plan orders list. The vendor's dashboard then reads "Payment not found".
- Vendors get an email when a PayNow plan order starts, and when their payment is rejected.
- A public `GET /api/health` route that answers 200 with a status and timestamp, for the CI smoke check and uptime monitors.
- A "Send test" button on the profile page's Telegram alerts card, shown while connected, sends a test message so you can check that alerts reach your phone.
- A vendor's page links to the Activity log scoped to that vendor, which now also finds rows recorded only against their subscriptions, event passes, plan orders, plan requests or support messages.
- The staff admin follows the shared `@merqo/ui` admin standard: one manifest, one tab bar (Overview, Vendors, Requests, Products, Print jobs, Billing, Plan orders while on, Feedback, Team, Activity) and a lint rule requiring the team check on every admin page and action.
- The Activity page filters by action and date, pages through the whole log, and can be scoped to one vendor with `?vendor=<user id>`. It shows only listed detail fields, so stored emails and contact details no longer appear in it. Resolving a support message is now logged as `merqo.support.resolve`.
- Vendors with a hand-renewed plan get one email when its renewal window opens (7 days before the end, Singapore time), sent by the daily trials cron. Apply migration `0060`; until then the run skips the reminders.

### Changed

- Fixed: a payment marked after its plan order expired is now picked up, and one that is declined or undone in PayKit returns the order to waiting.
- Internal: the AI harness follows Protostar 9.0.3, which fixes the docs check on Windows, and the unused `.husky/` hooks are gone. CI skips the staging-sync repeat run, starts less in each job and runs 4 test workers.
- Fixed: pressing Start in Telegram with an expired connect code no longer gets silence. The bot says it has expired and where to get a new one.
- Fixed: the Activity log and a vendor's Recent activity no longer show a billing open date or event pass start one day early. Timestamps are now printed as Singapore days, including in rows already logged. No stored data changes.
- On the profile page's Telegram alerts card, Send test sits beside Disconnect in the card footer, and both take the full width on phones. Bumped `@merqo/ui` from 0.91.0 to 0.92.0.
- The Telegram alerts card on the profile page matches the other profile cards, with the connection status and buttons in a row at the bottom. Bumped `@merqo/ui` from 0.90.0 to 0.91.0.
- Connect Telegram on the profile page opens a pop-up with the QR code. It says the code works once, for 30 minutes, offers "Get a new code" after it expires, and checks the connection when you come back from Telegram. Bumped `@merqo/ui` from 0.89.0 to 0.90.0.
- The Telegram alerts card on the profile page is one compact card: after opening the link, "Check connection" confirms it without a page reload. Bumped `@merqo/ui` from 0.88.0 to 0.89.0.
- Each Remove button on the team page is now named for its member to screen readers. A team change that fails refreshes the page, since it may still have been saved. Bumped `@merqo/ui` from 0.87.0 to 0.88.0.
- Staff confirm saving or clearing the billing open date and the revenue cap, and adding or removing a team member, in a dialog that states what will happen. The cap and team changes need a reason, saved in the Activity log, and log a started row before the change and then completed or failed; if the first cannot be written, nothing changes. Save date and Add member stay off until the field is valid. The team Remove button is large enough to tap. The Activity log records these under new capability names, filed together with the older rows.
- Fixed: Check first order stays off while the PayNow/UEN field holds an invalid number, and a bad number is no longer reported as a bad email. The message for a newly blocked trial now says the match may be the email, PayNow/UEN or PayNow mobile.
- The StockKit card and the FAQ say that StockKit can lower your stock count when a QKit order is completed, once the vendor links menu items and turns it on.
- Staff confirm granting kit access and saving a trial's PayNow/UEN, and give a reason to revoke kit access or override a trial, in a dialog that names the vendor. The override has a single reason field. Check first order still runs at once. The Activity log records these under new capability names, filed together with the older rows. Granting, revoking, saving a UEN and overriding log a started row before the change and then completed or failed; if the first cannot be written, nothing changes. Saving a PayNow/UEN needs 8 to 12 letters or digits, with a visible hint until then. A refused first order check is no longer logged, and an override that found a trial already running now says so instead of reporting a start.
- On wide screens a staff vendor page shows its panels in two columns, and a failed recent activity read offers Try again. Bumped `@merqo/ui` from 0.86.0 to 0.87.0 for both.
- Staff confirm minting, cancelling and settling an event pass, and declining a plan request, in a dialog that names the vendor and what is acted on. Cancelling and settling a pass need a reason, saved in the Activity log. The Activity log records these and resolved requests under new capability names, filed together with the older rows. Minting, cancelling and settling log a started row before the change and then completed or failed; if the first cannot be written, nothing changes. If a mint, cancel or settle errors but may have saved, the pass is read back, and staff are asked to check the pass list when that cannot be told; for a mint or a cancel the vendor's kits are then re-sent what the records say.
- Fixed: the staff overview no longer says every product is reporting beside a kit card that says otherwise. PrintKit, which sends no metrics to the hub, shows as "Not connected" instead of "Unavailable", and the status line says so. The status line also names any kit that is unavailable.
- Staff confirm a plan-order payment, a grant retry, a cancellation and a close as refunded in a dialog that names the order and says what will happen. Cancelling and closing need a reason, saved in the Activity log. Checking a payment still runs at once. The Activity log records these under new capability names, filed together with the older rows; confirming, retrying, cancelling and closing log a started row before the change, and if it cannot be written, nothing changes. A refused, failed or mismatched action is no longer logged as done.
- Staff confirm granting, cancelling, refunding and re-pushing a vendor's plan in a dialog that states what will happen. Cancelling and refunding need a reason, saved in the Activity log (the optional reason field on the refund dialog is gone). The Activity log records these under new capability names, filed together with the older rows. Granting, cancelling and refunding log a started row before the change; if it cannot be written, nothing changes. A grant that saves but cannot close the old plan, or cannot confirm whether there is one, now counts as done and warns staff, instead of showing an error.
- Staff confirm every payment and subscription change in a dialog that states what will happen. Recording a payment, pausing, ending a pause, changing plan and dropping a scheduled change are confirmed; pausing also needs a reason (the optional reason field on the pause form is gone); deleting a payment needs a reason and the vendor's email (or the amount) typed. Both reason dialogs say the reason is saved in the activity log.
- Fixed: an upgrade that leaves the old plan open now cancels the new one, so a vendor is not left on both. If closing errors but the old plan turns out to be closed, the upgrade stands; if it cannot be read back, both are left and logged.
- The Activity log records these under new capability names, filed together with the older rows. Recording and deleting a payment, pausing and changing plan log a started row before the change and then completed or failed; if the first cannot be written, nothing changes.
- The staff Team and Plan orders pages use the shared admin width, with members and orders laid out in columns on wider screens.
- The staff vendor list and vendor page use the shared `@merqo/ui` admin templates. The list keeps search, status and kit filters and the page number in the URL (25 a page, with a "Needs setup" status filter added). The vendor page shows key facts, what needs attention and the vendor's recent activity around the same controls.
- Fixed: a vendor's Activity log no longer includes that person's own staff actions on other vendors.
- Fixed: viewing a vendor now records the vendor as the target, so the Activity log names and links them. Earlier views stay blank.
- The staff overview follows the shared `@merqo/ui` overview layout: needs attention (each row says why and links on), key numbers with their periods, the kit cards, and onboarding counts as shortcuts. A read that fails now shows as unavailable instead of failing the whole page.
- The Feedback, Print jobs, Products and Requests admin pages use the wider shared page width.
- The Billing page and the vendor page views outside the shared template use the same wider shared page width.
- Bumped `@merqo/ui` from 0.85.1 to 0.86.0 for that layout.
- Staff vendor pages are addressed by account id (`/admin/vendors/<user id>`) instead of email, and their titles no longer hold the address. Old email links redirect. The Overview's attention links use the account id too. Known limit: old bookmarks still carry the email, so it can reach browser history until they are followed. A vendor with an account keeps their page after their last kit is revoked; an account with no kits or billing records gets a notice and no controls. An address with no account has no page and shows as plain text.
- Bumped `@merqo/ui` from 0.85.0 to 0.85.1: the Terms and Privacy Policy are version 2026-12-27, which discloses that GitHub stores the encrypted database backups and corrects brand casing.
- The daily trials cron logs its summary (`trials cron finished`), at error level when a step failed or reminders were skipped.
- Fixed: the heading on the Profile page no longer touches the form below it.
- Fixed: the Telegram alerts card on the Profile page sits in a column like the other cards, and its disconnect dialog now says your own alerts stop.
- The vendor dashboard is now an Overview: today's sales across QKit and PayKit (PayKit refunds taken off), setup steps before the first sale, one To do list (which replaces "Needs your attention"), coming bookings, then the kit cards. The nav and tab title read "Overview", and the page streams in while the kits answer.
- Vendors see festive decorations on the dashboard and sign-in page while a festival run is on (Christmas, Chinese New Year), with a Subtle / Colour / Off choice in the account menu. The admin console and all other pages stay plain.
- Bumped `@merqo/ui` from 0.81.0 to 0.84.0.
- Bumped `@merqo/ui` from 0.84.0 to 0.85.0: on wide screens the festive pattern also fills the dashboard's side margins.
- A hand-collected plan that is not set to cancel is now sent to the kits with `valid_until` at the end of its 7-day grace week (founder benefits too, still capped by the founder window), so kits no longer drop a vendor to Free on the day the period ends. Hub screens still show the period end. The first daily reconcile after deploy re-sends every such vendor once.
- A plan entitlement that a kit missed now reaches it without an admin: the push retries once on a network error, 429 or 5xx, a new daily cron (`/api/cron/entitlements`, 03:00 UTC) re-sends failed, changed, skipped and never-sent entitlements (leaving a kit that is down alone for the rest of the run), and a vendor's hub sync re-sends their failed ones, including a kit they have just joined.
- StockKit copy on the site now describes what the kit does (stock in and out, unit cost, total stock value, low-stock flag) and no longer claims per-dish or ingredient cost breakdowns.
- The CI workflow token is limited to `contents: read`.
- Fixed: a paid PayNow order that was not granted (held, refused, PayKit mismatch or a failed grant) now alerts the founder once; the cancelled-order payment check covers every order in its window instead of the newest 50; and a vendor can start at most 10 plan orders in 24 hours.
- Fixed: a "Close as refunded" that stops part way no longer lets the refunded order be granted, a founder alert about a plan order that does not send is tried again the next day, and a paid order whose amount or reference disagrees with PayKit can now be closed as refunded.
- An admin who has refunded a confirmed, ungranted plan order by hand can close it with "Close as refunded" on Plan orders. It moves no money.
- A vendor can renew a PayNow plan from the dashboard in its last 7 days, in grace or after it ends, at their founder price if they hold one. An early renewal starts when the current period ends. Needs migration `0059`, applied by hand; until then a renewal is refused before payment.
- Fixed: a founder's renewal was refused once the founder offer closed (migration `0059`), a second order could be opened while one was awaiting confirmation, and a pending order kept an old price. A payment on a cancelled order is now flagged for an admin, and two tabs can no longer open two payable orders.
- Founders copy on the waitlist, FAQ, Which plan and dashboard plan pages now says Pro at S$14.90 a month, locked in while you stay subscribed, with "Limited spots" instead of a spot count, a "first 20" cap or "for life".
- Admin list review follow-ups: Activity hides "Viewed vendor" events by default (a "Hide view events" box shows them) and drops hash fields from details; print jobs ask PrintKit for the latest 100 and say when that cap is hit, and unknown job sources show only the kit name; the products "Last incident" column says "None".
- Bumped `@merqo/ui` from 0.79.0 to 0.81.0: FoundersSpots shows "Limited spots", `SkeletonReveal`, `Input`/`Textarea` `showCount`, skeleton `delayMs`, `StatTile` `animateValue`; `TabsList` sliding indicator, popovers scale from trigger, `DataTable` long-token wrapping, 44px `PricingLadder` toggle.
- `@merqo/ui` repinned to 0.79.0: `DataTable` body cells wrap at word boundaries instead of mid-word, and headers no longer hyphenate.
- `@merqo/ui` repinned to 0.78.0: `DataTable` column headers wrap at word boundaries instead of mid-word, so the admin Vendor health kit-name headers no longer overflow on mobile.
- The vendor dashboard and landing page now use `@merqo/ui` `Button`, `Input`, `Select`, `Checkbox`, `Badge` and `ElevatedCard` instead of hand-rolled markup. A kit's metric list and the plan-order status lines show the first few entries with a "Show N more" toggle instead of silently dropping the rest.

### Added

- `POST /api/merqo/vendor-connect-status`: a kit asks whether a vendor has connected Telegram and gets `{ ok, linked }`, never the chat id.
- `POST /api/merqo/notify-vendor` takes an optional `button` (`{ text, url }`, https on `merqo.io` or a subdomain only) and now answers `sent` from the send result, with `reason` `not_linked`, `lookup_failed` or `rejected` when it is `false`.
- `POST /api/merqo/notify-founder` accepts `kind: "print_failure"` (vendor id, label count, failure reason; no free text), so PrintKit can tell the founder on Telegram that a vendor's labels are failing.
- The vendor dashboard shows a PrintKit tile with the vendor's own print stats and an "Open PrintKit" button, for vendors PrintKit reports stats for. It has no plan badge or upgrade button, since printing comes with the QKit plan, and it stays hidden until PrintKit serves `/api/merqo/vendor-metrics`.
- A vendor can no longer get a second 30-day Pro trial by signing up with a new email: the daily trial run now reads the PayNow UEN or mobile from PayKit and blocks a trial whose PayNow ID already had one (only against trials started after this release; nothing is backfilled). Needs migration `0057` applied before deploy
- "Refund and end now" on the admin vendor page ends a plan at once and records the refund in the activity log. Merqo moves no money; the refund is paid by hand.
- The daily `/api/cron/trials` run now emails vendors whose 30-day Pro trial ends within 3 days and who are not on a paid plan, once each, through Resend (`RESEND_API_KEY`, `RESEND_FROM`; skipped when unset). Needs migration `0055` (`trials.reminder_sent_at`, `trials_due_reminder`). No card is taken, so it says nothing is charged.
- The `schema fingerprint` workflow now fingerprints staging and production through a read-only `drift_reader` role, compares them with the expected fingerprint and the known list, fails on drift and keeps one `schema-drift` issue open or closed to match. It needs the owner setup in `docs/SCHEMA-DRIFT.md` (`scripts/schema-drift-reader-role.sql` plus two pooler-URL secrets). CI proves `drift_reader` can read no table rows and lists the row-capable functions it can execute. It also fails while `drift_reader` can read the pg_net queue and response tables (the founder Telegram bot token is in queued request URLs), unless the repository variable `DRIFT_ACCEPT_PG_NET_READ` is `1`.
- `POST /api/merqo/notify-founder`: a bearer-secret endpoint kits call after a successful `submit_support_message` or `submit_vendor_feedback` RPC, so kit help requests and feedback still reach the founder's Telegram now that the pg_net triggers are dropped. It inserts nothing and always sends to `MERQO_FOUNDER_TELEGRAM_CHAT_ID`.

### Fixed

- The landing page footer shows the current year.
- You could get past the check that stops you removing yourself from the team by sending your own id in upper case. The id is now validated and lower-cased before the check.
- The admin overview no longer shows healthy kits as lagging: kit metrics are now fetched before the per-vendor health checks, which had been slowing the metrics calls past the 2 second lagging limit, so the banner now agrees with /admin/products. The overview also gets a PrintKit card, and the order trend percentages are labelled "vs prior 7d".
- Admin lists no longer render every row at once: vendors, payments, requests, plan orders, team, feedback comments, activity, print jobs, vendor health and the overview waitlist and support cards are paged. Where a load cap can be hit the page says so. Admin cards, section headings, pills and empty states use `@merqo/ui`, all admin pages share one width, print-jobs and plan-orders rows read in plain words, Activity can hide "Viewed vendor" events, Clear date and Clear cap ask first, and page titles say "Merqo".
- Admin kit names no longer contain em dashes (migration 0058 renames `merqo.products.name` to QKit, LoopKit and so on), the kit dropdowns size to fit, destructive row buttons use the red outline style, payment method and print-job status use the shared Select, feedback cards show kit names, and "Merqo" is capitalised in admin messages.

- Admin vendor page: plan, interval and change-plan dropdowns fill their field, Cancel at period end and Refund and end now are told apart (outline versus red, refund last), the refund reason sits in its own field in the dialog and clears on close, non-destructive confirms (Mark settled, End pause, Drop change, trial override) are no longer red, the grant form groups its switches with the founder note and an explanation when founder is off, and Mark settled explains why it is disabled.

- Admin vendor page history and polish: ended subscriptions and event passes sit behind a "Show N past subscriptions" or "Show N past passes" toggle, newest first and five to a page; the period line says "In grace until <date>; record payment or renew" during grace and "Lapsed" only after it; every status pill (subscriptions, passes, kit entitlements, kits, incidents) uses one shared look and "Active"/"Cancelled" casing; a cancelled row no longer repeats "Cancelled" in its text; kit entitlements show kit and plan names, not raw slugs; dates read "17 Nov 2026"; the pause form sits behind "Schedule a pause"; the grant form's second date is now "Billing anchor date" with a hint; the trial override says why it is disabled; an "attention" activity card with no incidents says the kit gave no reason; sections use the shared `Section`, `EmptyState` and `ElevatedCard`.

### Documentation

- `docs/DEPLOY.md` and `docs/TELEGRAM.md` now describe one Telegram bot per environment: the staging bot's values on Vercel Preview and the production bot's on Production, each with its own webhook secret and `setWebhook` call, instead of calling the variables Production only.

### Changed

- Admin cancel now keeps the plan until the end of the paid period, then the vendor drops to Free with no 7-day grace; the vendor page shows "Pro until <date>, then Free". Needs migration `0056` (`subscriptions.cancel_at_period_end`). Switching plans still replaces the old plan at once.
- Granting a subscription from the admin vendor page no longer trusts a price from the form: the server quotes the catalog price and decides founder eligibility. A "Grant as founder" switch lets the admin opt out; a founder renewing their own plan keeps the founder price.
- A founder renewed with "Grant as founder" off becomes a normal subscription (founder flag and window cleared, list price).
- The daily `/api/cron/trials` run also closes subscriptions cancelled at period end once the period is over and reports `canceledAtPeriodEnd`.
- Text sizes below the 12px floor now use `text-xs`: the feedback list and support message row labels, the vendor activity, kit card and metric list captions, the qkit preview heading, and the tour example label in `globals.css` (0.75rem).
- `/api/plans` `founders` now carries `monthly_cents` and `annual_cents`, the locked Founders price read from `plans.founder_monthly_cents`.
- Founder Telegram alerts for hub feedback and help requests are now sent by the server action after the insert, using `MERQO_FOUNDER_TELEGRAM_CHAT_ID`. Migration `0054` drops the `pg_net` triggers, so the bot token no longer passes through `pg_net`'s publicly readable queue. Rotate the bot token and set the new env var (see `docs/DEPLOY.md`). Alerts for submissions made through a kit's own `submit_support_message` or `submit_vendor_feedback` RPC call are no longer sent.
- Moved `@merqo/ui` to v0.74.0. The shared footer no longer reserves bottom space for `BackToTop` unless asked, so footers on pages without the button are shorter on phones. The landing page, which renders `BackToTop`, passes the new `reserveBackToTop` prop through the footer adapter.
- Moved `@merqo/ui` to v0.74.1. `DialogContent` and `AlertDialogContent` now default to a `minmax(0,1fr)` grid column, so a wide child can no longer widen a dialog. No API changes.
- Moved `@merqo/ui` to v0.76.0 and wrapped the vendor dashboard page and its loading skeleton in the new `PageContainer` (full width), replacing the skeleton's own `max-w-7xl`. `/dashboard/profile` only redirects, so it needs no wrapper. A guard test, `src/app/dashboard/page-width.test.ts`, fails on any literal `max-w-*` class in dashboard `page.tsx` and `loading.tsx` files.

### Security

- Pin `minimatch` to 11.0.25 via the pnpm override for GHSA-p9q2-3w37-w9wr.
- Bump `vite` to 7.3.8 for GHSA-p4f5-76q4-ffq7 (dev server remote code execution).
- Pin `semver` to 6.3.2 and 7.8.6 via pnpm overrides to clear Dependabot alerts #37 and #38.
- Pin `parse5` to 8.1.1 via pnpm overrides for GHSA-wp8c-jm64-5g84 (high, denial of service), reached through `jsdom`.

## [0.26.0] - 2026-12-08

### Added

- `notify-customer` accepts an optional `button: { text, url }` that is sent as a Telegram inline URL button, and a new read-only `POST /api/merqo/customer-connect-status` returns `{ connected }` for a vendor and `notify_ref` without consuming the ref.

### Changed

- Public copy (home pricing line, FAQ, waitlist, which-plan) no longer states a charging start date and now says "Try Pro free for 30 days"; the founder offer is described as "for a limited time".

### Fixed

- `customer-connect-status` now reads through a new `merqo.customer_telegram_connected` RPC (migration `0053`) instead of selecting from `merqo.customers`, which has no table grants and made the route always 500. Apply `0053` before deploying.

## [0.25.0] - 2026-12-06

### Fixed

- The admin vendor page now shows a PrintKit activity card (data, "No activity yet", or "Couldn't load activity") for vendors with a PrintKit entitlement sync row, and `/admin/products` vendor health includes PrintKit. Activity cards for any kit now render an explicit empty or error state instead of disappearing, and the Kit entitlements list notes that PrintKit is included with qkit Full and needs no grant.

### Added

- Team-only `/admin/print-jobs` page listing recent PrintKit print jobs across vendors with 24h counts, status and vendor filters, and stuck-job highlighting (queued or sent but not printed for over 5 minutes).
- `notify-customer` responses now include `delivered`, true when the Telegram Bot API accepted the message (`sendTelegramMessage` now returns a boolean). Link previews are disabled on sent messages so Telegram's preview fetch cannot register as a link tap.

### Changed

- Brand display casing in user-facing copy: kit names read QKit, PayKit, PrintKit, LoopKit and StockKit, and the umbrella brand reads lowercase "merqo" (headings, aria labels, toasts, admin messages, Telegram replies, copyright). Identifiers, slugs, domains and env vars are unchanged.
- Brand casing in living docs (README, AGENTS.md, DESIGN.md, docs/ and folder READMEs): kit names are PascalCase and the umbrella brand is lowercase "merqo" in prose; identifiers, slugs, domains and env vars are unchanged.
- Repinned `@merqo/ui` to 0.70.0 (670fdb6), whose `kitDisplayName` helper PascalCases kit labels in the footer, kit metadata and Wordmark.
- Repinned `@merqo/ui` to 0.73.2 (ab2e6b1). The shared Privacy Policy moves to version 2026-12-06 with a new "Order receipts by email" section and Resend as a sub-processor, so vendors re-accept privacy on their next sign-in.

## [0.24.0] - 2026-12-02

### Changed

- Repinned `@merqo/ui` to 0.68.0 (5a08fd8). In the account menu, Text size is now a "Text size · 100%" submenu with a preset list from 75% to 200%, under a new Preferences label.

## [0.23.2] - 2026-12-02

### Changed

- CI: the readme-freshness check no longer counts CHANGELOG.md files, so a changelog entry does not require a README edit.

### Fixed

- `/admin/plan-orders` no longer shows a billing interval for Event Pass orders, which are one-off. Kit and bundle orders still show monthly or yearly.
- The `block-no-verify.sh` guard now judges `cd <repo> && git commit` against the target repo even when the commit message spans several lines.

## [0.23.1] - 2026-12-01

### Fixed

- The kit badges on the admin feedback page and the support-message list use `rem` font sizes, so the "Text size" setting scales them. Size is unchanged at 100%.

## [0.23.0] - 2026-12-01

### Changed

- Kit status labels are now dated and true: qkit reads "Pilot completed Sep 2026" (open for founding vendors) and every other kit reads "Deployed, early access". The "Piloting" and "In build" labels and the copy built on them are gone from the landing, hero, closing and FAQ.
- Kit feature copy: stamps on qkit orders are free (loopkit), paykit says Merqo never holds your money, and printkit says single-printer order tickets are free while multi-printer routing and labels are Pro.

## [0.22.1] - 2026-12-01

### Fixed

- The admin vendor detail page test pins the system date, so it no longer fails once its fixture dates pass.
- Upgraded the transitive `cross-spawn` to 7.1.x via a pnpm override to clear a critical dependency advisory (GHSA-ghv9-86vm-4v8m).

## [0.22.0] - 2026-12-01

### Added

- The dashboard and admin account menu has a "Text size" row (A-, percent reset, A+). The choice is saved per browser under `merqo:scale:dashboard`.

### Changed

- Repinned `@merqo/ui` to 0.67.0 (8d2da3a), which also takes in 0.66.0. Page titles, card titles and stat values render one size smaller, and dialog titles, form labels and select triggers follow the shared type scale.

## [0.21.0] - 2026-12-01

### Added

- Vendors can pay for a Pro or bundle plan by PayNow monthly or yearly (S$19.90 a month or S$199 a year). Vendors still eligible for the Founders offer (qkit or all access, offer open with spots left, not already a founder) are charged the founder price and granted as founders. The server decides interval-based amount and founder status; the client only sends the interval. If the offer fills between order and confirmation the vendor is granted as a non-founder at the amount paid and the order shows a problem on `/admin/plan-orders`, which also shows each order's interval and a Founder badge. Ordering a different interval for the same plan cancels the vendor's other unpaid order first and is refused while one is paid or awaiting confirmation. Apply migration `0052` before deploying.

### Changed

- The landing footer now uses the shared single-row `compact` layout, matching qkit, paykit, printkit, stockkit and loopkit. Wordmark, tagline, links, copyright and sign-in are unchanged.
- Repinned `@merqo/ui` to 0.65.1 (35444a3), which also takes in 0.65.0. Vendors see the signed-in landing header with Dashboard sitting 4px from About at sm and up, the same gap as FAQ to About. `fetchPlanCatalog` now reads only the flat Event Pass shape `{price_cents, days}`, which `/api/plans` already serves; no merqo code changed.
- The Record payment button uses the shared `AsyncSubmitButton`. Login and reset-password map auth errors with the shared `authErrorMessage` and `authErrorKind`, and `isAlreadyRegistered` is removed. The other inline pending buttons stay local because `AsyncSubmitButton` has no `disabled`, `onClick`, size or variant props.
- The plan-orders and admin plan-orders READMEs now describe the Confirm payment flow, including the `not_confirmable`, `already_confirmed`, `paykit_not_found` and `mismatch` outcomes and the `onConfirmed` callback.
- The Event Pass is stored and served only as a flat `price_cents` and `days`: `/api/plans` `event_pass` is now exactly `{price_cents, days}`, and migration `0051` drops `plans.per_cup_cents` and `plans.cap_cents` and renames `plans.min_cents` to `price_cents`. Apply `0051` right after this deploy; loopkit and stockkit must be on merqo-ui 0.64 or later first.

### Added

- `GET /api/plans` now includes an optional `founders` object (`cap`, `spots_left`, `closes_at`, `open`) so kits can show "X of 20 spots left"; the admin billing page shares the same `loadFounderOffer` helper.
- The vendor hub now shows what a granted PayNow plan order gives the vendor: "Event Pass active until <date>" (Singapore time) for a running pass, "<plan> plan active, renews <date>" for a monthly plan. Ended passes disappear, and a running Event Pass shows "Running" instead of a second buy button.
- Vendor PayNow plan orders can now complete: paykit has no owner screen for kit-created payments, so `/admin/plan-orders` gets a team-only "Confirm payment" button for orders the vendor marked paid. It asks the admin to confirm the money is in the bank app, confirms the payment in paykit, then grants the plan and audits the action.
- PayNow plan orders, off unless `PLAN_ORDERS_ENABLED=true`: a vendor can pay for any active plan through paykit (amount copied from `merqo.plans`), and the hub grants the plan once the payment is confirmed, checked from the return URL, an admin "Check payment" button on `/admin/plan-orders`, and a daily cron. A grant is idempotent per order: a dead run's claim is reclaimed after ten minutes (or by an admin "Retry grant" once it is that old) without minting a second event pass, which gets its id before it is minted, paykit's amount and order reference must match the order, late payments on expired orders still grant, cancelling checks paykit first, a vendor cannot order a subscription for a kit they already have, and every grant records who triggered it. Needs migration `0049`, env `PAYKIT_URL`, `PAYKIT_KIT_SECRET`, `PAYKIT_OWNER_VENDOR_ID`, `PLAN_ORDERS_RETURN_ORIGIN`, and a paykit kit key. Nothing changes for vendors while the flag is off.
- Demo video recorder (`scripts/demo`, `pnpm demo:record` and `pnpm demo:compose`): records the `one-account` scene (sign up, land on the kit dashboard) against a local Supabase and composes a captioned 1080x1920 clip. Copied from qkit, with the generic core kept apart from Merqo's flows and brand text.

### Fixed

- The dashboard "Pay for a plan" section shows catalog names and price lines instead of raw slugs: "Pro: S$19.90 a month" and "Event Pass: S$14.00 per event, up to 3 days". Active and open-order lines say "Pro" rather than "qkit". Only the monthly, non-founder price is shown, since that is all a plan order can buy.
- `/dashboard` no longer fails with "That didn't load" for vendors with a synced kit: relative times now render through a client wrapper, because `@merqo/ui`'s server `Timestamp` ran a hook component in the server render.

### Changed

- On staging and preview deployments (`VERCEL_ENV === "preview"`), `/login` hides the sign-up form and only offers sign-in (`src/lib/signup-enabled.ts`). Production signups are unchanged.
- Repinned `@merqo/ui` to 0.64.1 (855c2fd). The shared `authErrorMessage` matches rate-limit and network messages on word boundaries; no exports changed.
- Public pricing copy for 2027: the FAQ, waitlist, which-plan page and the pricing line say "Charging starts 1 January 2027. Free stays free." with Pro at S$19.90 a month or S$199 a year and the Event Pass at S$14 for up to 3 days; Starter, "free while we pilot" and per-cup wording are gone. `/api/plans` now returns the Event Pass as `{price_cents, days}` read from the catalog, and `@merqo/ui` is repinned to v0.64.0.
- 2027 pricing data: Pro is S$19.90 a month with a founder price of S$14.90 a month (S$149 a year) read from the catalog, and the Event Pass is a flat S$14 for up to three days with no per-cup settlement, so settling it no longer needs kit usage. Starter is retired: migration `0050` moves Starter subscriptions, scheduled plans, orders and requests to Pro (a duplicate Starter is folded into the vendor's Pro row, keeping the lower price and founder status), and every active Pro row now includes qkit, printkit and paykit. Charging starts 2027-01-01.
- Adopted more shared `@merqo/ui` 0.63 structure. Page title blocks use `PageHeader` (the waitlist and which-plan titles now share the standard title size and weight). Login and reset-password use `LoginForm` and `ResetPasswordForm`: the check-your-email step now shows inside the form instead of a separate screen, forgot-password confirms with an inline notice, and the reset form validates length and match with the shared messages ("Use at least 8 characters.", "Passwords do not match.") and shows "Updating…" while saving. Route loading skeletons use `Skeleton`, `StatTileSkeleton` and `ListSkeleton` (the admin loading state no longer draws its own fake nav bar, since the layout already renders it). The overview all-down notice and an unreachable product tile use `EmptyState`. The add-member, mint-event-pass and waitlist submit buttons use `AsyncSubmitButton` (the waitlist pending label is now "Joining…" instead of an ellipsis). The kit switcher announces the selected kit through `LiveRegion`. Not adopted: the other pending buttons need a variant, size, extra disabled state or click handler that `AsyncSubmitButton` lacks; `useTapStack` has no shared counterpart.
- `@merqo/ui` repinned to v0.63.0. The local badge is gone: admin and dashboard badges use the shared `Badge` (`gold`, `soft-destructive`, `success`), with slightly lighter type and padding. `--warning` is defined in `globals.css` (light and dark, at least 4.5:1 on the card) for the shared `warning` variant. `sgDay` is replaced by the shared `sgDayKey` and `startOfSgDay`, and the price and cap fields use `parseDollarsToCents` and `centsToDollarString`; a malformed grant price now shows a message instead of being sent. Sign-in and reset copy now comes from the shared `authErrorMessage`: wrong credentials read "Email or password is wrong. Try again or reset your password." and a reused password reads "Pick a password you are not using now."; duplicate signups keep the neutral "Check your email to continue." and are now also recognised by error code or "already exists" (`isAlreadyRegistered`, replacing `ALREADY_REGISTERED`). The shared classifier is broader than the old list, so these now get specific copy instead of the caller fallback: code-based and 429 rate limits, "security purposes", "easy to guess", MFA or TOTP failures ("That code did not work. Enter the latest code from your app.") and network failures ("Check your connection and try again."); unconfirmed email reads "Confirm your email first. Check your inbox for the link." No caller relied on the fallback for network or MFA errors. The badge `success` variant keeps the same `bg-primary/10` styling (no visual change), and former destructive Badge callers now use `soft-destructive`. A blank grant price is now rejected instead of granting at S$0 The vendor kit card and kit mockup outlines use `ring-foreground` tokens instead of rgba shadows.
- `@merqo/ui` repinned to v0.62.1. The About page's kit list now reads qkit "running in a pilot" and the others "In build", adds printkit and drops the one-sign-in sentence; the shared header and footer tap targets are at least 44px.

- Landing rebuilt on the shared journey pieces: the hero shows a kit switcher (qkit, with In build kits labelled as such) instead of the sample board and trust strip; a scroll-driven three-step journey (start with qkit, add in-build kits, manage them) replaces the benefits list, kit stacker and how-it-works; the FAQ is three rows with a link to /faq; a closing call carries the pricing line. Header Sign in, hero, waitlist and FAQ links are now at least 44px tall. The waitlist notice reads "We may email you about this kit."
- Landing: printkit joins the kit list, waitlist and ecosystem graph (in build). The kit list leads with outcome labels (Get paid, Bring them back, Know your stock, Print orders) with the kit name beside them. Dropped the unproven "a few vendors" and single sign-in / one-account claims; each kit is described as running on its own.
- `@merqo/ui` pinned at v0.61.1. Money now shows as `S$12.50` (was `$13` on the admin and dashboard cards, and billing text gains thousands separators), and relative times past a week show the Singapore date instead of `Nd ago`. The local `money`, `timeAgo` and `formatSgd` helpers are replaced by `formatMoney` and `Timestamp`, which also shows the exact time on tap.
- `/which-plan` and `/faq` now state the conditional billing terms (founder offer, 30-day Pro trial, pause, grace, manual PayNow payment) with no amounts.

## [0.20.1]

### Fixed

- `/dashboard` no longer fails with "That didn't load" for vendors with a synced kit: relative times now render through a client wrapper, because `@merqo/ui`'s server `Timestamp` ran a hook component in the server render.

## [0.20.0]

### Added

- Admin payments ledger and revenue total: record PayNow and bank transfer payments by vendor email in `/admin/billing` or on the vendor page, see the running total since a start date, and compare it with a cap the owner types in (Under cap, Near cap from 80%, Over cap from 100%). Admin only; no cap is set until entered. Needs migration `0048`.

## [0.19.0]

### Added

- Billing lifecycle for subscriptions collected by PayNow: a 7 day grace period after the paid period ends (the plan keeps working, admin sees "Grace: N days left", the vendor sees "Renewal due in N days"), pauses of up to 92 days in any rolling year that move the billing date out and grant nothing while they run, and plan changes where an upgrade applies at once with the pro-rata amount shown to admins and a downgrade waits for renewal. Pro-rata leaves paused days out, upgrades wait until a grace-period vendor renews, founder benefits follow the plan through grace and a pause moves the founder window, and a vendor who ever held a subscription no longer gets a trial. Needs migration `0047`.

## [0.18.0]

### Added

- Free trial: 30 days of Pro starting at the vendor's first qkit order, with no charge and no public price. A trial is blocked when the same normalised email or PayNow/UEN already had one. A daily cron (`/api/cron/trials`) and a "Check first order now" button on the admin vendor page start trials, and an admin can set a PayNow/UEN or override with a reason. The profile shows "Pro trial: N days left". Needs migration `0046`, `CRON_SECRET` in Vercel, and qkit reporting `firstOrderAt`.

## [0.17.0]

### Added

- Founder numbers: every founder gets a kept badge number, #01 to #20, shown in admin and as "Founding merchant #01" on the vendor's profile. A new `/admin/billing` page sets the billing open date; the founder offer closes at 20 merchants or 60 days after that date. The waitlist shows a live count of founder spots left. Needs migration `0045`.

## [0.16.1]

### Changed

- `@merqo/ui` repinned to v0.60.0 (`d9ba206`).

## [0.16.0]

### Added

- Public `/which-plan` page, "Which plan fits you": suggests Free, Starter, Pro or Event Pass by vendor type, with no prices and a conditional intro since Merqo is free during the pilot. A new FAQ row points to it.

### Changed

- `/legal/terms`, `/legal/privacy` and `/legal/accept` now use the shared `@merqo/ui` `LegalPage`, `legalPageMetadata`, `AuthShell` and `AcceptTermsForm`. Terms and privacy go through a local client wrapper because the package bundle drops the client boundary. The local `accept-form.tsx` is removed; the Sign out exit stays.

### Fixed

- The public landing, About, FAQ and waitlist pages labelled the signed-in nav with the full name while the dashboard showed the stall name. A new read-only `getLandingNavUser` helper reads `stall_name` (never creating a profile row) so every nav shows the dashboard's label, and falls back to the full name when the read fails or no row exists.
- Every signed-in visit to the landing pages returned a 500 on staging. The landing nav (a Server Component) passed `next/link` as `LinkComponent` to the client `LandingAccountNav`, and a function cannot cross that boundary. The prop is dropped, so the Dashboard and menu links fall back to plain `<a>`.

### Changed

- The landing nav passes Kits, About and FAQ as `LandingNav`'s `links`, so below 640px they collapse into a burger menu and the header stays one line at 375px. Kits now links to `/#kits`, so it works from `/about` and `/faq`. `@merqo/ui` repinned to v0.59.1 (`94eb454`).
- The vendor dashboard's account menu shows the stall name, using the shared `accountLabel()` fallback chain from `@merqo/ui` (stall name, then display name, then email local part, then "Account"), so it matches the landing nav. `@merqo/ui` repinned to v0.58.0 (`716824e`). The admin console keeps showing the email.
- `@merqo/ui` repinned to v0.57.0 (`b496faa`). `Providers` mounts `AppLinkProvider` with `next/link`, so every client export (`DashboardNav`, `AccountMenu`, `LandingAccountNav`, the auth forms) navigates client-side without a `LinkComponent` prop. `DashboardNav` no longer passes one, and the signed-in landing nav now gets `next/link` instead of plain `<a>`.
- `@merqo/ui` repinned to v0.56.0 (`9705d39`). The landing nav (home, about, faq, waitlist) now uses the shared `LandingAccountNav` and `toNavUser`, replacing the local account menu wrapper and `navAccount`. The menu gains Switch products, and feedback is filed with source "vendor". merqo has no vendors table, so the name comes from the auth user alone.
- Login, reset-password, MFA, no-access and `/auth/confirm` render inside `@merqo/ui`'s `AuthShell` instead of hand-built cards. The login "new to Merqo" toggle now sits under the card.
- The password requirements hint on login and reset-password is the shared `PasswordRequirementsHint`; the local `PASSWORD_REQUIREMENTS_HINT` copy is removed (the wording was identical).
- The admin vendor list search uses the shared `SearchField`, which adds a clear button and Escape to clear. The search box is now a fixed `sm:w-72` instead of `sm:max-w-xs`.

### Added

- Signed-in visitors on the public pages (landing, about, FAQ, waitlist) now get a Dashboard link and an account menu with Sign out, Help and Feedback, instead of only a Dashboard button.
- `DESIGN.md` records merqo's public-page values and the places the public pages still break the shared rules.
- A public `/faq` page built on `@merqo/ui`'s shared `FaqPage` (with FAQ JSON-LD). The landing nav's FAQ link now points to it at every width.
- `/auth/confirm` for own-domain email links: forwards links meant for a kit to that kit's `/auth/confirm` and verifies merqo's own on a Continue click, so email scanners cannot consume the token. The login page shows a message for `?error=link`. `NEXT_PUBLIC_PRINTKIT_URL` joins the kit URL overrides.
- A scheduled `staging-keepalive` workflow reads the staging database twice a week so the free-tier Supabase project does not pause, and fails if the read does not return 200.

### Fixed

- The landing nav no longer overflows at 375px: Kits and FAQ are hidden below `sm`, so the account avatar is no longer cut off and the page does not scroll sideways.
- The legal acceptance check now logs why it fails: an error when the read fails, and a warning with accepted versus required versions when they are not current. Both still send the vendor to `/legal/accept`. This is diagnostic logging for the sign-in `/legal/accept` loop incident.
- The `block-no-verify.sh` commit guard no longer blocks a `git commit` that runs in a feature-branch worktree of another repo when the session root is on `main`. A heredoc commit message or a trailing `| tail` made the `cd repo && git commit` chain non-strict, so the hook's cwd (the session root) was judged too. Commits that land on `main` are still blocked.

### Changed

- Landing: the kit stacker highlight now works by tap and keyboard focus, not hover only; the add/remove toggle has a 44px hit area; surfaces on the landing use `rounded-lg` with no shadow; small text is raised to `text-xs`; the hero board is labelled "Sample"; the benefits grid is a plain list and "How Merqo works" is a numbered list instead of three cards.
- A weak password on signup or on the reset-password form now shows which rule failed (length, character mix or a known breach), taken from the server response, and both forms have a tap hint stating the password requirements.
- `GET /api/plans` now requires the kit bearer secret and responds with `Cache-Control: private, no-store` instead of public CDN caching.
- `@merqo/ui` bumped from 0.51.0 to 0.54.0 (commit 378bd898). `globals.css` gains a `--success` token (light and dark) and `--color-success`, which the shared `DeltaPill` now uses.
- `@merqo/ui` bumped from 0.45.1 to 0.50.0.
- `@merqo/ui` repinned from v0.50.0 to v0.50.1: footer links get a 44px minimum touch height and a visible focus ring at every width, and the footer reserves bottom padding so the fixed Back to top button no longer covers them.
- `next` and `eslint-config-next` bumped from 16.4.2 to 16.4.6, fixing GHSA-mfr8-8qww-v76h.
- `@merqo/ui` repinned from v0.50.1 to v0.51.0. The footer now links to the `/faq` page after About.

### Fixed

- The `staging-keepalive` workflow reads `merqo.plans` instead of the dropped `merqo.billing_settings`, which returned HTTP 404.
- The `staging-keepalive` workflow authenticates with the staging publishable key in the `apikey` header only, replacing the legacy anon key and its `Authorization` header.
- The admin founder-grant error names the Pro plan instead of the old working name Counter.

## [0.15.1] - 2026-11-14

### Fixed

- The waitlist founding offer is conditional again: it applies to the first 20 founding merchants only if paid plans are introduced, and no longer implies that charging is planned.

## [0.15.0] - 2026-11-14

### Changed

- Plan catalog follows the 13 Nov 2026 pricing spec (migration `0044`): Starter S$14.90 and Counter (`qkit`) S$19.90, both now including paykit. loopkit, stockkit and All-Access are switched off (rows kept). Existing subscriptions keep their locked price and kit snapshot.
- A Starter subscription grants paykit's paid tier when it was sold with paykit; printkit and the full qkit tier stay Counter-only.
- Founder status requires a Counter (`qkit` or All-Access) subscription, enforced in the database trigger and the admin grant action.
- The waitlist founding offer now reads 20 spots, every kit released in the first year, done-for-you setup and a price that never goes up, with no price figures.

### Fixed

- Function hashes in the schema fingerprint ignore whole-line `--` comments and all whitespace, so production functions that differ from the migration source only in comments or layout no longer show as drift. Re-run the fingerprint on production and staging; fingerprints from the older script are not comparable.
- The schema fingerprint no longer truncates object names to 63 bytes, which collapsed overloaded functions and per-role grants into duplicate keys and hid or misreported drift. `drift-compare.mjs` now fails on duplicate keys. Re-run the fingerprint on production and staging. The qkit `booth_open` `service_role` grant is listed as known drift.
- The schema fingerprint (`scripts/schema-fingerprint.sql`) strips carriage returns before hashing, so objects applied from a Windows checkout no longer show as drifted against the Linux-built expected fingerprint. Re-run it on production and staging after this lands.

### Changed

- The admin lists' empty messages (overview products, products, requests, vendors, vendor detail kits and no-account notice, feedback, activity log) render the shared `EmptyState size="compact"` from `@merqo/ui` instead of hand-written dashed boxes. Copy is unchanged; padding goes from `p-8` to `px-4 py-6` and the background from `bg-card` to `bg-card/50`. The overview "Metrics unavailable" notice stays as is: it is a degraded-state notice, not an empty list.
- `@merqo/ui` moves from v0.44.2 to v0.45.1 (never v0.45.0, which does not build on clean installs). The root `error.tsx`, `not-found.tsx` and `global-error.tsx` now render `ErrorPage`, `NotFound` and `GlobalError` from the package with the same copy (the root global-error page, shown only when the root layout itself fails, no longer shows the wordmark because the shared `GlobalError` has no wordmark slot; `error.tsx` and `not-found.tsx` keep it); the error page gains a "Reference: <digest>" line when Next supplies a digest, a full-width 44px "Try again" button and a `main` landmark, and loses the `data-error-boundary` marker. `FORM_LABEL_CLASS` and `FORM_ERROR_CLASS` come from the package (identical strings) and `src/lib/utils.ts` is gone.
- The dashboard savings summary no longer says "Upgrade to Pro to save +S$X more". It now reads "Est. +S$X more with Pro features", stating the estimate without prompting a purchase while Merqo is a free pilot.
- The MFA form and the wordmark are now thin wrappers over `MfaForm` and `Wordmark` from `@merqo/ui`; error copy and the Supabase call order are unchanged. Shared-form differences: pasted text is reduced to six digits; the input gains a placeholder, `name="code"`, `pattern="[0-9]*"`, `aria-invalid` and `aria-describedby`, and non-digits are stripped as typed; the input is disabled while pending; the button reads "Verifying" while pending and ignores duplicate taps; the error clears on edit; thrown errors are shown; the QR code renders only for `data:image/` sources. The wordmark keeps its text and colour classes locally.

## [0.14.2] - 2026-11-11

### Changed

- `@merqo/ui` moves from v0.44.1 to v0.44.2. The terms, privacy policy, pilot agreement and About text are reworded so that charging and incorporation are conditional and Merqo is described as a personal software project. `LEGAL_VERSIONS` for terms and privacy moves to 2026-11-10, so signed-in vendors are asked to re-accept.

## [0.14.1] - 2026-11-10

### Changed

- `/waitlist` founding merchant offer now says Merqo is free during the pilot and that launch pricing applies only if paid plans are introduced, and describes Merqo as a personal software project not registered with ACRA, with the offer carrying over if that changes. Future pricing and incorporation are no longer stated as settled.

## [0.14.0] - 2026-11-10

### Added

- `/waitlist` shows a founding merchant offer (first 15 merchants, launch pricing locked for 12 months, nothing to pay today) with a note that Merqo is a sole trader not yet registered with ACRA.
- Terms gate (`/legal/accept`) now has a Sign out button so a user who declines has a way out, a hint under the disabled Continue button, and a heading that matches the rest of the app.
- Event Pass settle view on the vendor page: once a pass has ended it shows cups sold on qkit (read live from `/api/merqo/event-pass-usage`), total, prepaid and top-up due, and "Mark settled" records the offline-collected figures (migration `0043_event_pass_settle.sql`, new `settled` status). Merqo charges nobody; unavailable usage disables settle.
- Public, unauthenticated `GET /api/plans` returning the active plan catalog (`plans[]` cheapest first with `annual_cents`, plus the `event_pass` terms), revalidated every 5 minutes with public CDN caching, so kit plan pages fetch prices instead of storing them. Reads through the anon client via `loadPublicPlanCatalog()`.
- Entitlement pushes now reach printkit: migration `0042_printkit_push_only.sql` adds a `push_only` product status and a printkit row, `listEntitlementTargets()` feeds `syncVendorEntitlements`, and printkit stays out of `listLiveProducts()` surfaces and the admin grant dropdown.
- `/waitlist`: separate, unticked "Also send me occasional Merqo updates." checkbox. Migration `0040_marketing_consents.sql` stores the email, the exact wording shown and the consent time only when ticked; an unticked resubmission never erases an earlier opt-in, re-ticking refreshes it, and `withdrawn_at` records an operator-run withdrawal.
- Migration `0037_retention_purges.sql`: daily `pg_cron` purges for expired `telegram_link_tokens` (1 day after expiry), `legal_acceptances.ip` (nulled after 12 months, row kept), `support_messages` and `feedback` (24 months). Periods are conservative defaults pending owner confirmation and privacy-copy update.
- `docs/security/`: incident response runbook (PDPA breach notification steps, secret rotation, contacts, log template), subprocessor list and Do Not Call statement.
- Migration `0039_entitlement_sync_error_kind.sql`: `entitlement_sync.last_error_kind`, so the vendor page shows why a kit push failed (route missing, response not understood, network) instead of only the HTTP code.
- Loading skeletons for `/mfa` and `/profile`, matching the existing admin and dashboard pattern.
- `knip.json` (ignores `.claude/**` only) and `docs/meta/2026-10-24-fresh-eyes-sweep.md`, the close-out sweep record: knip run, loading-state review, coverage, bundle size, fixed, deferred and needs-owner lists.

### Changed

- `@merqo/ui` moves from v0.44.0 to v0.44.1. The `verifyKitAuth` per-slug bucket now counts failures only, so a valid key is never blocked.
- Local copies of `@merqo/ui` pieces are replaced by the shared exports and deleted (`lib/theme-props`, `lib/tier-label`, `lib/security-headers`, `lib/brand-icon`, `lib/action-result`), and `merqoNoLocalCopies()` is enabled in `eslint.config.mjs` so they cannot return. The Supabase client, server and middleware helpers, `lib/rate-limit` and the proxy now sit on the shared `@merqo/ui/supabase`, `@merqo/ui/kit-api` and `@merqo/ui/next` entries; each stays a thin wrapper that binds merqo's config. Kept through `allow`: those wrappers, `dashboard-nav`, `dashboard-tour`, the `use-async-action` adapter and `components/ui/badge`. The dashboard kit card now shows the shared `tierLabel` text, so an unmapped plan shows its capitalised name instead of a fixed fallback. `createServiceClient` now rejects, rather than throws synchronously, when `SUPABASE_SECRET_KEY` is missing.
- The local button, input, label, select, switch and tooltip primitives are deleted in favour of `@merqo/ui/primitives` (and `cn` is imported from there). Visible differences: buttons, inputs and select triggers grow to 44px on touch screens, and tooltips use the neutral popover surface with a border and a width cap instead of the solid foreground bubble. `ui/badge.tsx` stays local because the shared badge has no `gold` variant.
- `@merqo/ui` moves from v0.42.1 to v0.44.0. The new legal text bumps `LEGAL_VERSIONS` to 2026-11-08, so vendors are asked to re-accept the terms. `StatCard` is deprecated upstream but still works.
- The accepted-drift list `scripts/schema-drift-known.txt` is now empty: stockkit migration 0028 dropped `product_components`, `stock_movements.linked_movement_id` and their functions on prod and staging, so the drift check no longer hides them.
- `@merqo/ui` moves from v0.38.0 to v0.42.1. The admin overview uses the shared `StatCard` (replacing `components/dashboard/stat-card.tsx`; the card shell is now the shared elevated card), and `ConfirmDialog` replaces the local `ui/alert-dialog.tsx`: `ConfirmAdminAction` becomes a thin adapter over it and the vendor downgrade button uses it directly. Action failures now show inline in the dialog instead of a toast, and a failed downgrade request no longer closes the dialog.
- Release flow for merqo and every kit is now `feat/*` or `fix/*` into `staging`, then `staging` into `main` by merge commit. Vercel deploys `staging` on push (`vercel.json` enables it), CI runs on pushes to `staging`, and the `staging sync` workflow no longer calls a Vercel deploy hook, so the `VERCEL_STAGING_DEPLOY_HOOK` secret can be deleted. `docs/STAGING.md` and `docs/DEPLOY.md` describe the new flow.
- Admin and Telegram copy drops em dashes and "Couldn't"/"Please": empty product tiles read "No data yet", and the entitlement re-push toast says "Updated N kits" or "N kits could not be updated".
- Error copy is specific and calm: the error boundaries, 404, team add/remove and waitlist now say what could not be done ("Could not join the waitlist. Try again.") and log the raw error server-side.
- Admin pages share one header (Admin eyebrow, display title matching the nav label, one-line description) and set per-route browser titles. Admin empty states use one dashed-card pattern with plain copy that says what appears there.
- Admin nav slimmed to Overview, Vendors, Requests and Products (collapsing below `lg`); Team, Feedback and Activity moved to a "More admin pages" row that wraps on narrow screens and marks the current page. `/admin/health` now redirects to `/admin/products`, which carries the vendor health table. Vendor nav label "Dashboard" is now "Kits", empty metrics read "No data yet"
- Browser titles use `%s | merqo` with a sentence-case default, and the dashboard and profile pages set their own titles. Both page headers now follow the shared pattern (eyebrow, display title, one-line description), and the dashboard intro drops em dashes and "control room".
- Bump `@merqo/ui` to v0.37.0. `VendorTelegramSection` now renders the connect QR as an `<img>` data URI rather than injecting SVG markup, and checks the Telegram deep link against an allowlist before showing it. merqo's `https://t.me/<bot>?start=<token>` links pass unchanged.
- `vercel.json` sets `git.deploymentEnabled` so Vercel builds only `main`. PR branches no longer get a Vercel preview, which keeps the Hobby team under its daily deployment cap; CI's `build` job still builds every PR. For an on-demand preview, run `vercel` from the branch (see `docs/STAGING.md`).
- `staging-sync` workflow pushes to `staging` with a `merqo-staging-sync` GitHub App token instead of `GITHUB_TOKEN`, because a ruleset limits pushes to `staging` to that app.

### Removed

- Dead exports found by `knip@6.44.2`: the unused `cn` helper in `lib/utils` (and with it the direct `clsx` and `tailwind-merge` dependencies, still supplied by `@merqo/ui`), the `lib/admin` re-exports of `groupVendorGrants`, `findVendorGrant` and `filterVendorGrants`, and the `use-async-action` re-export of `navigatingAway`. Eight other values and six types used only inside their own file are no longer exported, and five unused types are deleted.

### Fixed

- ESLint skips the generated `coverage/` folder, so `pnpm check` no longer fails after a local coverage run.
- Login and profile no longer show raw Supabase error text: known cases map to plain copy via `authErrorCopy`, everything else gets an action-specific "Could not X. Try again." line, and the stall name is now labelled "Business name".
- The top paid tier is labelled "Pro" (Free / Starter / Pro) instead of "Qkit" on the dashboard kit card, the admin subscription controls and requests, and the public `/api/plans` plan name. Stored `qkit` tier and plan slug values are unchanged.
- Buttons and inputs reach a 44px minimum touch target on coarse pointers (desktop sizes unchanged); loading skeletons now expose `role="status"`, `aria-busy` and a screen-reader label, and stop pulsing under reduced motion.
- Admin console header no longer overflows horizontally between 640px and about 1083px: `@merqo/ui` bumped to v0.38.0 (`aa3c216`) for `DashboardNav`'s `collapseBelow`, and the admin layout uses `"xl"`. The vendor dashboard keeps the default.
- e2e: confirming an admin dialog now waits for the dialog to close before the next step. The page behind an open dialog is aria-hidden, so the cancel-subscription test read the trigger as gone while the action was still in flight, then loaded the activity log before the audit row existed.
- Vendor admin page: dates and the date-input defaults are shown in Singapore time (an event pass minted for 2 Nov no longer reads 1 Nov to 3 Nov); canceled subscriptions read "Cancelled. Period was A to B." without the renew hint; both cancel spellings display as "Cancelled"; the kit-reported Pro/Free badge is gone from activity cards (the tier lives in Kit entitlements); long emails and sync rows no longer cause horizontal scroll.
- `block-no-verify.sh` no longer blocks commits made from a git worktree on a feature branch: Windows drive-letter paths (`C:\...`, `C:/...`) in the hook cwd, `cd` and `git -C` targets are normalised for Git Bash, and quoted paths containing spaces stay one token. Regression test: `bash .claude/hooks/block-no-verify.test.sh`.

### Security

- CCSP C3: Postgres-backed fixed-window rate limiter (migration `0041_rate_limit.sql`, `src/lib/rate-limit.ts`). Per-IP limits: waitlist 5/hour, password sign-in 10/15 min (now a server action), every `/api/merqo/*` bearer route except `legal-status` 300/min (rejected 401s are logged without the secret). Support and feedback submissions 10/hour per user. All fail open when the counter is unreachable.
- Client IP now comes from `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop, never the spoofable first hop. `legal-accept` caps `ip` at 64 characters; `notify-customer` and `notify-vendor` cap `message` at 4096.
- Kit bearer routes cap free-form strings (`kit_slug` 64, `notify_ref` 128, `phone` 32, `doc_version` 64) via `src/lib/kit-route-limits.ts`; oversized values get the existing 400. `legal-accept` truncates `user_agent` to 512 instead of rejecting it. `docs/DEPLOY.md` now points at the live `qkit.merqo.io` / `www.merqo.io` domains.
- Override transitive `minimatch` to `>=11.0.1 <12` (Dependabot alert 27, moderate DoS via globparts amplification) in `pnpm-workspace.yaml`.

## [0.13.0] - 2026-11-02

### Added

- Entitlements: `src/lib/entitlements/` derives what each vendor may use per kit from `merqo.subscriptions` and the new `merqo.event_passes`, and pushes it to each live kit with `POST {app_url}/api/merqo/entitlement` (bearer `provision_secret`). A 404, timeout or network error is recorded in `merqo.entitlement_sync`, never thrown. Contract documented in `src/lib/entitlements/README.md`.
- Vendor admin page: grant, change and cancel subscriptions, mint and cancel event passes, per-kit push state with Re-push. The vendors list shows "Founder slots left: N of 20".
- `/admin/requests`: queue of plan-change requests from vendors (`merqo.subscription_requests`), resolved from the vendor page or declined.
- Admin-collected (`admin_manual`) subscriptions end at `current_period_end` and renewal is a re-grant; the vendor page shows "Ends {date}" and a Lapsed badge. Kits must enforce `valid_until` and the event pass window themselves.
- Granting a plan offers "Replace current plan" (on by default), cancelling the superseded subscriptions in the same action. Event passes start at Singapore midnight.
- Migration `0038_entitlements.sql` (event passes, subscription requests, entitlement sync, `user_id_for_email`) with pgTAP coverage. Apply after 0036.

### Changed

- The `founder` flag in the entitlement payload is true only while founder benefits run.
- `vendor_links.plan` now comes from the merqo-derived tier, refreshed on every dashboard sync; the plan a kit reports no longer overwrites it.
- Dashboard upgrade and downgrade buttons file a merqo request instead of calling qkit. qkit's own request routes stay until slice 3a removes them.

### Removed

- `upgrade-request`, `downgrade-request` and `postKitAction` (merqo-to-qkit request calls).

## [0.12.0] - 2026-11-02

### Changed

- Landing copy now follows the readiness ladder: qkit is piloting; loopkit, paykit and stockkit are in build. `KitStatus` is `piloting | in-build`, with labels in the kit list, timeline, graph, and dashboard discovery cards. Claims for features that are not built (cards, e-invoices, automatic receipts, stock alerts, cross-kit syncing) are removed or reduced to what exists.

### Added

- `/waitlist?kit=<loopkit|paykit|stockkit>` page: the waitlist form with the kit preselected (validated with Zod), and a "Clarence may email you about this kit." notice.
- Kit badges with a one-line explainer (Running with a few vendors / Built, not yet tried with vendors) on the landing, and the single pilot pricing line on the hero.

### Removed

- shopkit and reachkit from every public surface (the `vendor_links` waitlist status and tables stay). The dashboard Coming soon/Planned sections, its waitlist button and action are removed too, since no kit is left in those states.
- The public `/legal/pilot-agreement` page.

### Fixed

- Add-team placeholder used a `merqo.sg` domain; now `merqo.io`.

## [0.11.0] - 2026-11-02

### Added

- Pricing foundation (migration `0036`): `merqo.plans` seeded with the approved ladder, All-Access bundle and Event Pass; `merqo.subscriptions` with a locked price and kit snapshot, a `founder` flag whose cap of 20 founders is enforced in the database, and one active subscription per vendor and plan; `merqo.billing_credits`. Active plans are publicly readable; writes are service-role only.
- `src/lib/pricing/`: integer-cent price math (annual, co-term proration, All-Access upgrade credit, Event Pass charge and settle) and a typed plan catalog loader. Nothing charges anyone yet.

### Removed

- The bundle-discount toggle on `/admin`, its server action, `src/lib/billing-settings.ts` and the `merqo.billing_settings` table. The approved pricing has no per-count or combination discounts.

## [0.10.0] - 2026-10-30

### Added

- Schema drift check: `scripts/schema-fingerprint.sql` fingerprints every table, column, constraint, index, trigger, policy, function and grant in the six kit schemas; the `schema fingerprint` workflow builds the expected fingerprint from all six repos' migrations; `scripts/drift-compare.mjs` lists missing, extra and changed objects. Owner runbook: `docs/SCHEMA-DRIFT.md`.

## [0.9.1] - 2026-10-30

### Changed

- Every foreign key column in the `merqo` schema has an index (migration `0035`), so RLS filters and cascading deletes no longer scan whole tables. New pgTAP test covers those indexes, RLS on every table, and `admin_audit` access.

## [0.9.0] - 2026-10-29

### Added

- `/admin/health` (nav link "Health"): one table of vendors with incidents in the last 72 hours, or an `attention`/`stuck` status, on any kit they are active on, worst first. Each row links to the vendor page; a kit that fails or times out shows "No data" in its cell.
- Vendor detail kit cards show "Incidents (last 72 h)": kind, count, last time, and recent reference ids with their codes. No names, phones, messages or amounts.
- Overview "Needs attention" counts vendors flagged on the health page and links there.
- Opening a vendor detail page writes a `view_vendor` audit row carrying only `email_hash` (first 12 hex chars of sha256 of the lowercased email), shown as "Viewed vendor" on `/admin/activity`.
- `getTenantHealth()` (`src/lib/tenant-health.ts`): pooled per-vendor kit reads (6 at a time, 3000 ms timeout each).

### Changed

- Vendor-activity payloads are validated with `vendorActivityPayloadSchema` from `@merqo/ui/contracts`; the local copy is removed. Kits that return no `incidents` still parse.

## [0.8.2] - 2026-10-25

### Fixed

- The CSP blocked Google profile pictures (`*.googleusercontent.com`), so the account menu showed no avatar for Google sign-ins. `img-src` now allows them, matching the other kits.

## [0.8.1] - 2026-10-25

### Fixed

- Gold text on tinted or card surfaces used `gold-foreground` (navy, meant for solid gold), so the admin "lagging" banner and the vendor headline metric were unreadable in dark mode. New `--gold-text` token (AA on every surface it sits on, light and dark) replaces it there and on the landing hero pill.
- Admin overview banner counted lagging kits as reporting too ("4 reporting · 4 lagging" with 4 kits). Each kit now counts once, via `countHealth`.

## [0.8.0] - 2026-10-24

### Security

- Nonce-based CSP (`script-src` without `unsafe-inline`) on every per-request route, set in `proxy.ts` from `@merqo/ui/security`; static pages keep the static policy. The `@merqo/ui` pin moves to v0.35.0.
- `X-Robots-Tag: noindex, nofollow` and a disallow-all `robots.txt` on every non-production deployment.
- Operator console now requires a verified TOTP second factor (`aal2`) on every `/admin` page and action. Password-only sessions are redirected to the new `/mfa` enrol/verify page.
- Duplicate host-only auth cookies are cleared on every request instead of once behind a marker (a re-created duplicate sent vendors to /login).
- The CSP allows the Vercel toolbar origin outside production, so staging shows no CSP console errors from it. In the nonce policy the toolbar script itself stays blocked: `strict-dynamic` ignores host allow-lists, so turn the toolbar off for preview in Vercel.
- Zod parsing for the auth callback query, kit slugs in upgrade, downgrade and waitlist actions, and the legal-accept redirect.
- `no-restricted-imports` keeps the service-role client to `src/lib` and `src/app/api`; the three Server Actions that need it say why.

### Added

- Signed-in render smoke and CSP e2e specs; the e2e job builds and serves the production bundle in CI.
- `docs/security/2026-10-24-data-inventory.md`.

## [0.7.8] - 2026-10-24

### Changed

- Lint config now consumes the shared `@merqo/ui/eslint` preset (`@merqo/ui` v0.35.0): comment and directive hygiene, size and complexity limits, and a ban on colour literals and the em dash in `src`. `eslint-plugin-sonarjs` 4.2.2 and `@eslint-community/eslint-plugin-eslint-comments` 4.8.1 pinned. `eslint.config.test.ts` asserts the key rules resolve to `error`.
- `DashboardPage`, the kit-stacker graph and journey scheduler split into helpers to meet the complexity and parameter limits. No behaviour change.
- Em dashes removed from user-facing copy; an unparseable timestamp now shows `-`.

## [0.7.7] - 2026-10-24

### Security

- `zod` 3.25.76 to 4.6.6 (GHSA-mrhx-c7xc-m3w5, memory exhaustion on oversized constrained collections). `z.string().uuid()` and `z.string().email()` became `z.uuid()` and `z.email()`; test fixture UUIDs are now RFC-valid because Zod 4 checks the version and variant. An override pins any transitive `zod` below 4.6.6.

- Dev tooling advisories: `vitest` and `@vitest/coverage-v8` to `4.1.12` (`@vitest/mocker` GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp), `vite` pinned as a direct dev dependency at the first patched version of its major (GHSA-587h-7wmj-h5pm and five more), `undici` override raised to `>=7.30.1`, `fast-uri` override raised to `>=4.2.3`. `@supabase/supabase-js` is now an exact pin instead of a caret range.

- `next` and `eslint-config-next` 16.3.8 to 16.4.2. next `>=16.0.0 <=16.4.0` has two critical unauthenticated remote code execution advisories, GHSA-2464-fhr4-w9xw (Image Optimization API with SVG files) and GHSA-673q-mjm6-r5xr (`use cache` functions returning typed arrays), and a high Server Actions denial of service, GHSA-p3m5-59mp-jv5r. They failed the dependency-audit job on every open PR. `pnpm audit --prod --audit-level=high` is clean again.

### Docs

- `docs/TELEGRAM.md`: day-2 runbook for merqo's Telegram bot. It covers where each value lives (the bot token is in both Vercel and Supabase Vault, and both must change together), a `getWebhookInfo` health check, the order for rotating the token or the webhook secret, keeping the owner account safe (two-step verification, Transfer Ownership), and why staging and previews run with Telegram off.
- `docs/DEPLOY.md`: the three `TELEGRAM_*` variables are Production only, not Production + Preview, because a bot has one webhook. `MERQO_CUSTOMER_SECRET` gets a separate Preview (staging) value. The bot is the family's only one; the text about qkit's and loopkit's own bots is gone.

### Added

- Staging rollout to every kit: `docs/STAGING.md` now documents the env model in use (team shared variables split into Production and Preview copies, per-project staging secrets, the `staging`-branch-only auth cookie domain), Deployment Protection turned off on staging projects (the `all_except_custom_domains` setting still challenged branch domains), the Supabase URL configuration and exposed schemas that must be set before the first sign-in, resuming an interrupted schema load, and a checklist for loopkit, paykit, stockkit and printkit. `staging-registry.sql` covers qkit, loopkit, paykit and stockkit, refuses to run with a placeholder left, and can be re-run. The rollout checklist notes that paykit's seed also sets qkit's hosted-pay-page `return_origin`. The `staging sync` workflow now triggers the Vercel deploy hook in `VERCEL_STAGING_DEPLOY_HOOK`, since Vercel does not git-deploy a commit it already built for production.

- Staging environment (pilot with qkit): `docs/STAGING.md` covers the staging Supabase project, the `staging` branch served at `staging.merqo.io`, the `Preview` env vars that point previews at staging instead of production, the staging-first gate for PRs that add a migration, and the Supabase free-plan limits (separate project instead of branching, pause after 7 days idle). New `scripts/staging-migrate.sh` loads migrations into staging with psql (the kits share one migration history table with overlapping version numbers, so `supabase db push` cannot), `supabase/seed/staging-registry.sql` wires the staging kit registry, and the `staging sync` workflow keeps `staging` on `main`.

### Changed

- The kit URL fallbacks in `src/lib/kits.ts`, used when `NEXT_PUBLIC_QKIT_URL`,
  `NEXT_PUBLIC_LOOPKIT_URL`, `NEXT_PUBLIC_PAYKIT_URL` or
  `NEXT_PUBLIC_STOCKKIT_URL` is unset, are now each kit's `https://<kit>.merqo.io`
  host instead of the deleted `*-sg.vercel.app` projects. Production sets all
  four, so nothing changes live. `.env.example` now lists
  `NEXT_PUBLIC_STOCKKIT_URL` and its comment matches. Test fixtures use the
  same hosts.
- The vendor dashboard and the admin console now share one header, built on `@merqo/ui`'s `DashboardNav` like the kits: the admin section links sit in the same bar, with a burger on phones, and the dashboard account menu gains a "Switch products" list of the kits. Both areas now end with the site footer (no sign-in link), and the profile and vendor-detail "back" links use the shared `BackButton`.

- Pin `@merqo/ui` to commit `7b386558af36a1cbf008a9b4c4073c07ffc105ba` (tag `v0.34.2`) with matching build permission. Signing out from the account menu now keeps reading "Signing out…" until `/login` loads, and the shared component no longer treats the `redirect()` throw as an error, so Merqo's own wrapper that swallowed it is removed.
- Internal: the AI harness follows templateCentral 6.0.4. Hook commands no
  longer depend on the shell's current directory, the end-of-turn test run
  is skipped when nothing changed, the guard against skipping git hooks
  closes six gaps and reads the branch of the directory a command runs in
  (so commits from a git worktree are not blocked by the main checkout's
  branch), and the pull-request doc gates fail when the base branch is
  missing. See the dated entry in `AGENTS.md`.
- Pin `@merqo/ui` to commit `9b202ba529dfd8fecbcbb9a2cc9f37efba4bd7d4` (tag `v0.32.3`) with matching build permission. Long info tooltips now wrap inside the screen instead of staying on one line that runs off a phone, and tests that import `@merqo/ui` no longer load about 3,400 Simple Icons modules. Here that fixes the savings summary and kit card tooltips, which were a single 1,271px line.
- Pin `@merqo/ui` to commit `a8063218e5954bef35242550070606628d79375a` (tag `v0.32.2`) with matching build permission. Every info icon now takes taps through a transparent 44px touch area on touch devices; the icon is drawn as before and nothing moves. Here that covers the savings summary and kit card info icons, which were 16px targets.
- Pin `@merqo/ui` to commit `cb9dd39ab56d6bc2030d30edb7474ee8ebf60820` (tag `v0.32.1`) with matching build permission. The info icons on the dashboard's savings summary and kit cards now open on a tap as well as on hover and keyboard focus; a phone or tablet could not open them. `StatTile` and `InfoTooltip` also accept optional class overrides, unused here.
- Share health and trend presentation, isolate profile section saves, and keep one cross-feature brand mark; remove unused UI modules.

- The repository moved from the `cljiahao` GitHub account to the `merqo-io` organization. `@merqo/ui` now installs from `github:merqo-io/merqo-ui` at the same tag, with the lockfile and tarball URLs updated to match.
- The `secret scan (gitleaks)` CI job runs the pinned gitleaks release binary, verified against the release checksum, instead of `gitleaks-action`. The action is free only for personal-account repos and needs a paid license on organization-owned ones, so every run failed after the move to `merqo-io`. It scans the PR commits, or the pushed range on `main`.
- Bumped `@merqo/ui` to `v0.32.0`, which adds `ImageUploader`'s
  `deferUpload` mode and `commitPendingImages` (upload an image only when
  its form is saved). Nothing here adopts it: this app's only uploader is
  the profile icon, which saves the moment an image is picked, so upload on
  pick is already upload on save.
- Added the v0.32.0 tarball URL to `pnpm-workspace.yaml`'s `allowBuilds`,
  replacing the `set this to true or false` placeholder pnpm inserts on a
  bump.

### Security

- Adopt the immutable audited shared UI commit for upload lifecycle, storage URL validation and safe money parsing fixes; constrain its build permission to the locked source URL.

- Restrict customer synchronization to trusted backends and owner triggers, and prevent direct calls to the founder notification helpers.
- The public `vendor-avatars` bucket had no size or MIME limit, so the
  browser-side resize in `ImageUploader` was its only guard. A direct storage
  call with a signed-in JWT could upload an arbitrarily large file, or a
  non-image such as HTML that the public bucket would then serve. Migration
  `0030` sets 5 MB and JPEG/PNG/WebP only, matching the kits' image buckets,
  pinned by two new pgTAP assertions.

### Fixed

- Keep destructive admin confirmations open after returned failures or rejected requests, with pending controls and retry feedback.

- Improve small brand-text and input-boundary contrast in both themes while preserving primary button fills and decorative separators.

- Compare the actual Terms, Privacy and Pilot versions from each locked shared-UI commit instead of rejecting harmless package-tag differences.
- Grant the admin service the missing billing singleton read/update permissions.
- Replacing or removing a profile icon no longer leaves the old image in storage.
  `ImageUploader` names every upload randomly and nothing ever deleted the object
  it replaced, so each change orphaned one file. The save handler now deletes the
  previous avatar after a successful save, and deletes the fresh upload after a
  failed one, via a new best-effort `removeReplacedAvatar` in
  `src/lib/image-upload-adapter.ts`. It checks all three public avatar buckets,
  since all five apps share one signed-in user and one `avatar_url`, and ignores
  OAuth provider pictures. A failed save also now restores the previous avatar
  instead of showing one that was never saved.
- Bumped `@merqo/ui` to `v0.31.4`, which adds `storagePathFromPublicUrl`.
- Removed `set this to true or false` placeholder lines from
  `pnpm-workspace.yaml`'s `allowBuilds`. pnpm inserts one for each previous
  `@merqo/ui` tarball URL on a version bump, and earlier bumps committed them.
  pnpm tolerated them, so CI stayed green, but they were junk in a build-script
  allowlist.
- Bumped `@merqo/ui` to `v0.31.3`: where a browser cannot encode WebP,
  `canvas.toBlob` silently returns a PNG, which `resizeToWebp` had
  mislabelled `image/webp`. It now falls back to JPEG.
- `resizeToWebp` on a filename with no dot returned the whole name as the
  extension (a file called `photo` gave `ext: "photo"`). Fixed upstream in
  v0.31.1 and picked up here.

### Changed

- Bumped `@merqo/ui` from `v0.29.3` to `v0.31.2`. v0.31.0 replaced the
  package-wide `"use client"` banner with per-module directives, so a
  plain-data export is a real value inside a Server Component rather than
  an opaque client-reference stub — the root cause of the 2026-09-18 RSC
  crashes across the kits.
- Adopted four primitives promoted into `@merqo/ui` v0.31.0, deleting the
  merqo copies: `safeRedirectPath` and `resizeToWebp` (were
  `src/lib/safe-redirect.ts` / `image-resize.ts`), `BackToTop` (was
  `src/components/landing/back-to-top.tsx`) and `GoogleMark` (was
  `src/app/login/google-mark.tsx`).
- The landing `Footer` is now a thin adapter over the shared `Footer`
  rather than a second copy of the same layout. merqo is the hub, not a
  kit, so it passes `copyright` and `signInLabel` overrides to keep
  "© 2026 Merqo" and "Sign in →" instead of the kit-oriented defaults.
  Both props were added upstream for this; rendered output is unchanged
  and `footer.test.tsx` passes untouched.

## [0.7.6] - 2026-09-16

### Changed

- `ElevatedCard`, `SOCIAL_LINK_FIELDS`/`SocialLinksFields`, and `qrSvg` now
  come from `@merqo/ui` (bumped to v0.29.1) instead of a merqo-local copy —
  each was confirmed duplicated across 2 or more sibling kits before
  promoting. `landing/footer.tsx` was left untouched: its copy ("© 2026
  Merqo", "Sign in →") genuinely differs from the shared `Footer`
  component's fixed kit-oriented strings, so it isn't a blind-mergeable
  case.

## [0.7.5] - 2026-09-09

### Security

- Adopt the immutable audited shared UI commit for upload lifecycle, storage URL validation and safe money parsing fixes; constrain its build permission to the locked source URL.

- Bumped `vitest` and `@vitest/coverage-v8` to `4.1.11` (from `3.2.6`).
  Clears GHSA-82fw-gwwq-j7x9 (`@vitest/mocker` path traversal / arbitrary
  file read, patched only in `4.1.11`). merqo has no Stryker, so the
  `fast-uri` / `qs` advisories other kits also cleared do not reach this
  tree. Full suite green on vitest 4 with no test or config changes.

## [0.7.4] - 2026-09-09

### Security

- Adopt the immutable audited shared UI commit for upload lifecycle, storage URL validation and safe money parsing fixes; constrain its build permission to the locked source URL.

- Bumped `next` to `16.3.4` (`eslint-config-next` to match) and refreshed
  `browserslist` to `4.28.9`. Clears two critical Next.js RCE advisories
  (GHSA-p293-qw3h-jr36, GHSA-2xp9-vwfh-vxw4) and two high `browserslist`
  advisories (GHSA-73wf-gq98-2v4g and its sibling). merqo already builds
  without `output: "standalone"`, so no config change was needed.

## [0.7.3] - 2026-09-07

### Fixed

- `docs/DEPLOY.md`'s founder-Telegram-alerts setup was missing the one
  step that actually makes it work: Telegram refuses to deliver a message
  to a chat id the bot has never been messaged by, so the runbook now
  says to message merqo's own bot first, before storing the chat id in
  Vault. As written before this fix, the feature would silently do
  nothing.

## [0.7.2] - 2026-09-07

### Added

- Founder Telegram alerts: a help request or feedback submission from any
  of the 6 kits now pings a single fixed Telegram chat, via a Postgres
  trigger (migration `0029`) on `merqo.support_messages`/`vendor_feedback`/
  `feedback` rather than any app-code change, since every kit's write
  already funnels into these three tables. Requires a one-time Vault
  secret setup — see `docs/DEPLOY.md`.

## [0.7.1] - 2026-09-07

### Fixed

- Landing page CTAs (`Nav`, `Hero`, and the sticky mobile CTA) hardcoded
  `href={authed ? "/admin" : "/login"}`. `/admin` is gated by
  `requireMerqoTeam()`, so any signed-in vendor who isn't Merqo team
  (i.e. every real vendor) clicking their own homepage's main CTA got
  bounced to `/no-access` ("You're not on the team yet") instead of
  their dashboard. All three now route through `/post-login`, the
  existing single role-routing funnel, instead.

## [0.7.0] - 2026-09-07

### Changed

- `/about`'s origin-story content moved into `@merqo/ui`'s new shared
  `AboutMerqo` component (one source, reused by every kit's own `/about`
  page too) — this page now only supplies `Nav`/`Footer` and the CTA.
- `@merqo/ui` bumped to `v0.25.0`: a pre-lawyer-review legal-wording pass
  (no em dashes, PDPA-accurate rights language, added missing
  no-warranty/IP clauses to the standard Terms), and a "← Back" button
  on every `/legal/*` page.

## [0.6.0] - 2026-09-06

### Changed

- Dropped the required typed legal-name field from terms/privacy
  acceptance — a plain ToS/Privacy clickwrap doesn't need a signatory
  name for evidentiary strength beyond the existing (vendor_email,
  auth_uid, doc_type, doc_version, ip, user_agent, timestamp) record;
  `legal_acceptances.legal_name` (added `0027`) is dropped again in
  `0028`. `@merqo/ui` bumped to `v0.24.0` (`TermsAcceptanceCheckbox` no
  longer takes `legalName`/`onLegalNameChange`).

## [0.5.0] - 2026-09-06

### Added

- `/about` — a public "Why Merqo" page telling the qkit origin story (a
  messy coffee-cart queue at a wedding) and how the rest of the kit family
  grew out of it, plus a founder/business-name line matching the legal
  docs' phrasing. Linked from the landing `Nav` and `Footer`.

## [0.4.0] - 2026-09-06

### Added

- Legal documents: `/legal/{terms,privacy,pilot-agreement,end-customer-notice}`
  pages rendering `@merqo/ui`'s shared Terms of Service, Privacy Policy,
  Pilot/UAT Agreement, and end-customer notice content, linked from the
  landing footer. A new `merqo.legal_acceptances` table (append-only —
  vendor email, auth uid, doc type/version/hash, legal name, IP, user
  agent, timestamp) records who accepted what; `POST
/api/merqo/legal-accept` and `GET /api/merqo/legal-status` are
  bearer-secret endpoints every kit calls to record and check acceptance.
  A session-level gate (`requireVendorSession`) redirects a signed-in
  vendor with stale or missing acceptance to `/legal/accept` before they
  can continue — fails closed on any error, and does not gate the accept
  flow itself. merqo's own Telegram bot gained `/privacy` and `/stop`
  commands on its customer-facing `/start` flow; `/stop` clears consent
  for both the qkit notify-ref path and the loopkit phone-reuse notify
  path. Companion changes ship in the same-day `qkit`/`loopkit`/`paykit`/
  `stockkit`/`printkit` PRs. Not yet legally binding for public self-serve
  signup — see `@merqo/ui`'s own CHANGELOG and the design spec's "Launch
  gate" section for what's still pending (ACRA registration, a lawyer
  pass on 3 clauses). Full design:
  `docs/superpowers/specs/2026-09-04-merqo-legal-docs-design.md`.

## [0.3.0] - 2026-08-31

### Changed

- `/dashboard` is now open to every signed-in user, not just vendors with an
  active kit grant. Merqo is a free management hub with no Pro tier to gate —
  a seller who has onboarded a kit (or none yet) reaches the dashboard
  directly. A user with no kits gets a "pick a kit to get started" hero over
  the discovery section; one or more kits gets the usual savings + per-kit
  overview. `requireActiveVendor()` → `requireVendorSession()` (signed-in
  only), `resolveHome()` drops its active-kit branch, and `/dashboard/pending`
  is removed (its UI folded into the dashboard's zero-kits state). See
  `docs/superpowers/specs/2026-08-31-open-merqo-dashboard-design.md`.

### Added

- `merqo.vendor_sync_state` (`0023`): a per-email throttle marker so
  `syncVendorKits()` — which the now-open dashboard runs on every render —
  skips its per-kit HTTP fan-out within a 60s window. Fresh logins bypass it
  (`/post-login` passes `force`). Service-role only, RLS-on / zero-policy.

## [0.2.0] - 2026-08-27

### Added

- Cross-kit vendor-activity view: `/admin/vendors/[email]` now shows a
  live "Activity" section, one card per kit the vendor is `active` on —
  each kit's own triage status (`StatusBadge`, skipped when a kit has no
  per-vendor health concept), plan, and kit-chosen metrics
  (`@merqo/ui`'s `StatTile`). New `GET /api/merqo/vendor-activity` bearer
  contract (`src/lib/vendor-activity-client.ts`/`vendor-activity-schema.ts`),
  generalizing the existing `vendor-status` precedent — a kit that hasn't
  implemented it yet, 404s, or is briefly down just renders no card, never
  an error. See `docs/business/2026-08-26-cross-kit-vendor-activity-design.md`.
- stockkit flipped to `status = 'live'` in `merqo.products`
  (`0022_stockkit_live.sql`) — it shipped its own full merqo cutover
  (metrics/vendor-status/vendor-provision/vendor-activity endpoints) this
  same session and was previously silently excluded from vendor sync,
  provisioning, and metrics pulls despite being listed `live` on the public
  landing since `kits.ts`'s original seed (same bug class `0013`/`0014`
  already fixed for loopkit/paykit).
- Bumped `@merqo/ui` to v0.22.1 to pick up the shared `StatusBadge`/
  `DataTable` components (already adopted by every kit this session) —
  merqo's own console hadn't been bumped onto them yet.
- Admin-audit trail: a new `merqo.admin_audit` table (immutable at the
  grant level from day one — service_role gets `select`/`insert` only, no
  `update`/`delete`), mirroring every sibling kit's own `admin_audit` +
  `recordAudit()` convention. Every real mutating admin action now records
  a row — kit-access grant/revoke, team add/remove, the bundle-discount
  toggle, and support-message resolution — via `recordAudit()`
  (`src/lib/admin.ts`). A new `/admin/activity` tab renders the trail
  through `@merqo/ui`'s `AuditLogTable`.

### Fixed

- Cards were visually indistinguishable from the page background in both
  light and dark mode — the Harbour Control rebrand set `--card`/
  `--popover` to the exact same OKLCH value as `--background`. Restored a
  distinct card treatment in both modes (`src/app/globals.css`); both
  deltas were widened further in follow-up passes after reading as too
  subtle at a glance.
- Landing hero no longer claims Merqo is "starting with queues" — the real
  first customer segment is event carts/pop-ups (weddings, private
  events), not queue-clearing hawkers, and the live kit family already
  covers loyalty/payments/stock beyond queues alone.
- `src/app/admin/layout.test.tsx` used the global `screen` object, which
  queries all of `document.body` instead of just its own render output —
  an intermittent "multiple elements found" failure under vitest's worker
  parallelism. Switched both assertions to `render()`'s own bound queries,
  scoped to that render's container.
- The favicon/apple-touch-icon (`src/lib/brand-icon.tsx`) still rendered
  the old "Control Room" pine-green/marigold hex after the Harbour
  Control rebrand — a real visible bug, not just stale docs. Also fixed
  a stale code comment in `vendor-metric-list.tsx`.

### Changed

- Bumped `@merqo/ui` to v0.20.0: `StatCard` (`src/components/dashboard/`)
  now wraps the new shared `StatTile`/`DeltaPill` content instead of a
  fully local implementation — no visible change, merqo's own card shell,
  icon slot, and 3-state trend indicator are unchanged.
- Dashboard onboarding tour: added a fourth step spotlighting the active-kit
  grid (`data-tour="kit-cards"`, new tour-only anchor on
  `dashboard/(app)/page.tsx`), dropped a trailing arrow from the copy, and
  added an example kit-card preview to that step's description, matching
  the example-card treatment every other kit's own tour now has on its
  first step.
- That preview's plan-tier pill now renders the real `Badge` component
  instead of a hand-copied color, so it can't drift from what the badge
  actually looks like.
- Fixed the spec-doc link this added to `src/components/README.md` — was
  two directory levels short of the workspace root.
- Brand theme: `globals.css`'s color tokens replaced with "Harbour
  Control" (harbour-navy primary, buoy-amber accent), light and dark,
  replacing "Control Room" (pine-green + marigold-gold). Purely
  cosmetic — no component/behavior change.
- Bumped `@merqo/ui` to v0.19.0: the account menu's theme control now sits
  behind a collapsed "Theme · {current}" submenu instead of three
  always-expanded radio options.

### Added

- Manual Light/Dark/System theme control, via `@merqo/ui`'s `AccountMenu`
  (bumped to v0.18.0), now wired up by wrapping the root layout in
  `next-themes`' `ThemeProvider` (`attribute="class"`). `globals.css`'s dark
  token block moved from a pure `@media (prefers-color-scheme: dark)` query
  to a `.dark` class selector (`@custom-variant dark (&:is(.dark *));`), so
  the account menu's toggle can now override the OS preference instead of
  only following it.

- Vendor Telegram connect (Phase A2): consolidates qkit's and loopkit's own
  separate per-kit vendor-alert bots onto merqo's shared bot (the same one
  Phase B+D built for customers). New `merqo.vendor_telegram` table
  (`vendor_id` PK, own-row RLS, no client write grant) and a `kind` column
  on `merqo.telegram_link_tokens` (`'customer'` default-backfilled or
  `'vendor'`; `notify_ref`/`kit_slug` now nullable) the webhook route's
  `/start` handler branches on. Two new bearer-secret endpoints
  (`/api/merqo/vendor-connect-token`, `/api/merqo/notify-vendor`) and a new
  `VendorTelegramSection` component in `@merqo/ui` (v0.15.0), wired into
  merqo's own `/profile` page via a server action that mints a connect
  token directly (no HTTP hop). No new bot/env-var setup — reuses the
  already-live bot token. Every vendor who'd previously linked qkit's or
  loopkit's own bot must reconnect once via merqo's profile page — an
  expected consequence of retiring those bots, not a bug. Unblocks qkit's
  and loopkit's own Phase A2 plans, which retire their local bots and call
  these endpoints instead.

- Customer Telegram connect (Phase B+D): merqo's own third Telegram bot
  (`/api/telegram/webhook`), distinct from qkit's and loopkit's own Phase A
  vendor-alert bots, plus two bearer-secret endpoints
  (`/api/merqo/customer-connect-token`, `/api/merqo/notify-customer`) that
  qkit and loopkit call — the first kit → merqo HTTP direction in this
  codebase. `merqo.customers` widened (nullable `phone`, new
  `telegram_chat_id`/`consent_given_at`/`pending_notify_ref` columns) so a
  customer can connect via Telegram alone; new `merqo.telegram_link_tokens`
  table. `notify-customer` supports two mutually exclusive lookup modes:
  `notify_ref` (single-use) and `phone` (a standing connection, never
  cleared). Requires a manual BotFather bot registration, new env vars, and
  a one-time `setWebhook` call before qkit/loopkit can consume it — see
  `docs/DEPLOY.md`.

- Shared `merqo.customers` table + `upsert_customer()` RPC, mirroring
  loopkit's own proven phone-keyed customer shape — closes the biggest
  gap flagged by the 2026-07-28 cross-kit retention research (only
  vendor identity was shared across kits before this, not customer
  identity). Substrate only — no new UI yet, qkit and loopkit adopt this
  as separate PRs.
- Cross-kit bundle-discount toggle on the admin overview page
  (`BundleDiscountToggle`) — the 15/25/30% bundle discount ships off by
  default; this is the admin-facing lever to flip it on later, once
  there's real cross-kit adoption data justifying it. Backed by a new
  singleton `merqo.billing_settings` table (public-read, service-role-only
  write). No kit reads this flag yet — the discount computation itself
  stays Phase 3-gated.

### Fixed

- Landing page's "kit stacker" graph showed loopkit and paykit as
  coming-soon/planned instead of live — `src/lib/ecosystem.ts` hand-copied
  each kit's launch status separately from `src/lib/kits.ts`'s source of
  truth, and the copy had drifted. `status` is now derived from `KITS`
  directly, with a regression test asserting the two never diverge again.

### Changed

- ESLint now runs `sonarjs.configs.recommended` (the plugin's full rule
  catalog) instead of just `no-commented-code` — bug-pattern, code-smell,
  and React/JSX rules across the app. Fixed all 18 real findings this
  surfaced rather than suppressing them (nested-ternary/nested-function
  extractions, a global-shadowing rename, super-linear regex fixes in DB
  migration tests, test-assertion tightening); two scoped disables remain
  for genuine test-fixture cases.

- Display font switched from Big Shoulders to Fraunces (the shared family
  display face — see
  `docs/business/2026-08-13-typography-family-standard.md`). qkit
  already used Fraunces; this brings Merqo in line with the rest of the
  family now that cross-kit SSO means vendors move between kits under
  one identity, so a per-kit display face reads as a seam rather than a
  feature. Body (Geist) and mono (Geist Mono) fonts are unchanged. The
  brand-icon mark's font fallback also switched from the system
  sans-serif stack to the Georgia serif stand-in, matching Fraunces
  being a serif.

### Fixed

- Second frontend-design/impeccable critique pass. Found and fixed:
  - Global CSS defect: `globals.css`'s `* { border-color: var(--border); }`
    reset was unlayered while Tailwind v4's generated utilities live in
    `@layer utilities` — an unlayered rule always wins the cascade over a
    layered one regardless of selector specificity, so it silently
    overrode every `border-<color>` utility in the app (every
    `border-primary/*`, `hover:border-primary/*`, `border-destructive/*`,
    `border-gold/*`) to the plain neutral border, no matter which color or
    opacity was requested. Wrapped it in `@layer base` so utilities can
    override it as intended. Restores the color signal on the vendor
    dashboard/admin "needs attention" bands, the admin status banner, and
    every hover-highlighted card.
  - Sign-out surfaced a raw `NEXT_REDIRECT` error toast on every use: the
    shared `AccountMenu`'s `useAsyncAction` hook forwards any throw from
    the action it's given to `onError`, and `signOutAction`'s
    `redirect("/login")` throws Next's internal redirect signal to do so —
    the redirect itself still worked, but every sign-out also flashed a
    confusing "NEXT_REDIRECT" toast. `src/components/account-menu.tsx` now
    wraps the call and swallows that specific control-flow error.
  - Admin overview's onboarding funnel could show a stage's step-conversion
    as e.g. "200%": `waitlisted`/`granted`/`using` are documented as
    distinct, non-narrowing populations (`using` can exceed `granted` by
    design), so a "% of previous stage" figure was mathematically invalid
    for this data and routinely printed nonsensical values. Removed the
    misleading percentage; the funnel now shows only the raw counts and
    relative-magnitude bars.
- Four `loading.tsx` skeletons (admin overview, admin/vendors, admin/team,
  dashboard) narrower than the real page they precede, causing a visible
  layout shift the instant real data replaced the skeleton on every
  navigation into those routes. Widened each to `max-w-7xl` to match.

### Changed

- Design pass from a completed frontend-design/impeccable critique:
  swapped the display font from Bricolage Grotesque to Big Shoulders
  (a more distinctive, less-default choice for the app's few
  brand-personality spots); added a primary/secondary card-treatment
  distinction so a vendor's own active-kit cards read differently
  from kit-discovery pitches and admin list rows; merged the vendor
  dashboard's "Requested"/"Finish setup" sections into one
  urgency-first "Needs your attention" band, matching the admin
  overview's existing pattern; gave the admin nav's active tab its
  own visual signal instead of colliding with its hover state; and
  aligned the admin stat grid's spacing with the rest of the app.
- Bumped `@merqo/ui` to `github:cljiahao/merqo-ui#v0.10.0` for its new
  optional `LinkComponent` prop on `AccountMenu` (and `DashboardNav`, which
  forwards it to the `AccountMenu` it composes) — previously both hardcoded
  a plain `<a>` for internal navigation, forcing a full page reload on every
  click in Next.js consumers. `src/components/account-menu.tsx`, the sole
  wrapper around the shared `AccountMenu` (used standalone by both the
  vendor-dashboard and admin-console headers — this repo doesn't consume
  `DashboardNav`, see below), now passes `LinkComponent={Link}` (`next/link`)
  so its Profile/switch-persona links use client-side navigation.
- Bumped `@merqo/ui` to `github:cljiahao/merqo-ui#v0.9.0` and adopted its new
  `LandingNav` shell component (`wordmark`/`end` slots) in
  `src/components/landing/nav.tsx`, replacing the hand-rolled sticky header
  markup — same classes, same wordmark/links/CTA, now sourced from the
  shared package. v0.9.0 also fixes `DashboardNav`'s header to use an inner
  `max-w-7xl` container instead of full-bleed; this repo doesn't consume
  `DashboardNav` (see below), so that fix doesn't apply here.
- Migrated onto `@merqo/ui` (`github:cljiahao/merqo-ui#v0.8.1`), the shared
  component package for the kit family. `useAsyncAction`, `InfoTooltip`,
  `Section`, `TwoColumnSections`, and `ImageUploader` are now delegated
  (`src/hooks/use-async-action.ts` and `src/lib/image-upload-adapter.ts`
  are thin adapters); `DashboardTour` and `account-menu.tsx` compose the
  shared `DashboardTour`/`AccountMenu` instead of hand-rolling the tour
  overlay and dropdown. The now-redundant local `feedback-form.tsx`/
  `support-form.tsx`/`info-tooltip.tsx`/`section.tsx`/`image-uploader.tsx`/
  `tour.css` were deleted. `account-menu.tsx` is shared by both the vendor
  dashboard and admin-console headers; neither header adopts the shared
  package's composed `DashboardNav` (Merqo's dashboard has no nav links to
  show, and the admin console's tab-row nav is visually distinct enough to
  keep hand-rolled) — see the root README for the full scope writeup.
- Added `src/app/dashboard/profile/page.tsx`, a redirect to `/profile` —
  `@merqo/ui`'s `AccountMenu` hardcodes its Profile link to
  `/dashboard/profile`, but Merqo's real account page is shared across
  personas and lives at the top level.

### Fixed

- `.env.example` was unreadable via Read/Bash tools — a `Read(**/.env.*)`
  wildcard in `.claude/settings.json`'s `permissions.deny` shadowed the
  explicit non-secret variant sitting right beside it. Replaced with the
  actual set of secret-env variants.
- Admin console description (`/admin` route list) in this README was
  missing `/admin/products` and `/admin/feedback` — both have existed for
  a while, the doc just hadn't caught up.
- Dashboard onboarding tour re-triggered on every visit to `/dashboard`
  despite #29's "stamp on start, not finish" fix. Root cause: that fix's
  mark-seen write is fire-and-forget from the client
  (`dashboard-tour.tsx`'s `onFirstSeen`), and the tour's own second step
  spotlights `@merqo/ui`'s `AccountMenu` trigger, whose dropdown renders
  links as plain `<a>` tags, not `next/link` — so clicking one (as the
  tour invites) triggers a hard page navigation that can abort the write
  before it lands, leaving `tour_seen_at` unset.
  `src/app/dashboard/(app)/layout.tsx` now also stamps `tour_seen_at`
  synchronously during its own server render whenever it's unset — a
  write that lands before the response is even sent, immune to any
  client-side navigation race. `tour-actions.ts`'s `markTourSeen` is
  refactored to share the upsert (`stampTourSeen`) with `layout.tsx`
  instead of duplicating it.

### Added

- templateCentral 5.13.0's comment-hygiene enforcement layer (PostToolUse
  hook, husky pre-commit warn, CI gate scoped to added lines).

- `merqo/src/lib/kits.ts` and the landing ecosystem graph now mark
  stockkit `live` (with a new env-overridable `STOCKKIT_URL`) instead of
  `planned` — the config had never caught up to stockkit's actual shipped
  inventory tracking + Free/Pro tier.

### Changed

- Landing footer rebuilt to match qkit's exact single-row layout
  (wordmark, tagline, copyright, sign-in link as flex siblings), dropping
  the extra `qkit`/`Kits` links to keep a single link like qkit's footer.
  The bottom call-to-action band above it was also removed — qkit's
  landing page never had one.

### Fixed

- Dashboard onboarding tour now stamps `tour_seen_at` as soon as it
  auto-runs, not when it finishes — a refresh mid-tour no longer makes
  it re-run on every dashboard load.

### Added

- First-visit dashboard onboarding tour (driver.js overlay + floating "?"
  replay button), ported from Qkit/Stockkit per the cross-kit dashboard-nav
  standard's "Standard 3". Seen-state lives in a new, Merqo-dashboard-only
  `merqo.dashboard_prefs` table with owner-only RLS, not on the shared
  `merqo.vendor_profile` table other kits also write to.
- FAQ nav link and a back-to-top button on the landing page, matching the
  cross-kit landing-page parity pass.
- Shared-session SSO across `*.merqo.io` kits: `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN`
  scopes the Supabase auth cookie to `.merqo.io` in production, so signing
  in on one kit signs you in on the rest. A one-time cleanup in
  `src/lib/supabase/middleware.ts` clears each already-signed-in vendor's
  pre-existing host-only cookie (forcing a single re-login) without
  clobbering a same-request token refresh.

### Fixed

- Login page's card container now uses the shared `ElevatedCard` and its
  Google icon lives in its own `google-mark.tsx` component, matching the
  pattern used across every kit's login page (cross-kit login-page parity
  pass).
- Landing nav and mobile sticky CTA now say "Sign in" (was "Log in"),
  matching the cross-kit landing-page parity pass.
- Browser-tab title now uses the cross-kit "Name | Tagline" Title Case
  format: "Merqo | Hub For Small-Business Kits" (was "Merqo: hub for
  small-business kits").
- `.husky/lib/pre-commit.sh` used `xargs -d '\n'`, a GNU-only flag not
  supported by BSD xargs (macOS default) — broke every local commit
  touching a staged .ts/.tsx/.js/.mjs/.cjs file. Swapped for portable
  `tr '\n' '\0' | xargs -0`.

- Browser-tab title now matches sibling kits' "name: tagline" shape
  ("Merqo: hub for small-business kits") instead of an em dash + full
  sentence.
- Dashboard, admin console, and landing navbar height, padding, and logo
  size now match qkit's spec (`px-5 py-3.5`/`py-4`, `text-3xl` logo).

### Added

- Savings-estimate info tooltips on the dashboard, explaining the flat
  per-kit/per-plan methodology behind the "Est. $X saved" figures.

### Fixed

- Dashboard navbar/logo, avatar menu, and profile page brought to parity with
  qkit/loopkit/paykit's established patterns: the dashboard Wordmark is now
  a clickable link and the header uses fluid padding instead of a fixed
  height; the avatar menu's "Get help" and "Report a problem" items are
  merged into one, matching every sibling kit; the profile page now has
  stall name, profile icon upload, change password, display name, and
  social links, wired to the shared `merqo.vendor_profile` RPCs.
- Google OAuth sign-in now forces English (`hl=en`) so the consent screen
  doesn't fall back to the browser/account locale.

### Changed

- Migrated git hooks from lefthook to husky — lefthook's unsigned
  `lefthook.exe` is unconditionally blocked by Windows Smart App Control on
  this machine; husky has no native binary. Same checks, same rigor.
- **templateCentral 5.12 harness migration.** `next` pin
  loosened from an exact version to `^16.2.11` to match the canonical scaffold
  convention (already on the CVE-2026-64642 floor, no behavior change).
  `.claude/settings.json`'s `permissions.deny` gained the canonical
  `Read(./.secrets/**)`, `Read(**/.env.*)`, `Read(./**/dist/**)`, and
  `Read(./**/.turbo/**)` entries alongside the existing enumerated ones.
  `.claude/skill-usage.log` added to `.gitignore` ahead of first use.

### Fixed

- **The admin console had no mobile burger/hamburger menu.** `AdminNav` was a
  flat, non-collapsing link row that wrapped or overflowed on small screens —
  the only nav in the whole kit family without a collapsing mobile menu.
  Restructured `AdminNav` to own the entire sticky header (burger + wordmark
  - `AccountMenu`) instead of splitting it across `layout.tsx` and a client
    subcomponent, so the burger's open/close state and the mobile tab panel it
    reveals live in one place. Now matches every kit's burger-beside-logo
    pattern. `AGENTS.md` and the affected READMEs were synced to the current
    file layout in the same pass.
- **loopkit's `products.status` was incorrectly `coming_soon`**, excluding it
  from vendor auto-discovery (`listLiveProducts()`) since the `0004` kit-
  consolidation migration, despite `src/lib/kits.ts` already showing it as
  fully live. Corrected in `0013_fix_loopkit_live_status_and_provision_secret.sql`.
- **A newly-added kit never appeared on `/dashboard` without a full logout/
  login.** "Add {kit}" just opens the other kit's own signup page — merqo
  only re-checks `vendor_links` via `syncVendorKits` from `/post-login`
  (a fresh sign-in). `/dashboard/pending` already had a defensive sync +
  "Check again" for the zero-active-kits case, but `/dashboard` itself (what
  a vendor with an existing active kit lands on) never synced at all.
  `/dashboard` now syncs on every load, the same as `/dashboard/pending`.

- **`service_role` couldn't read tables added after the first migration.**
  0001's `grant all on all tables in schema merqo to service_role` only
  covered tables that existed when it ran — every table added since
  (`support_messages`, `kit_events`, `vendor_profile`, `vendor_feedback`)
  never got an equivalent grant, so a byte-for-byte fresh migration replay
  (a new local dev instance, or CI) hit permission-denied on the service
  client's direct reads (e.g. the admin Overview page's support-message
  read). New migration `0012_service_role_table_grants.sql` re-applies the
  grant to cover everything added since. Found via real local-Supabase e2e
  testing, not the pgTAP suite (which runs as the Postgres superuser and
  never exercises table-level grants).
- **Team lookup past 1000 auth users.** `listTeamMembers`/`addTeamMemberByEmail`
  (`src/lib/admin.ts`) now paginate `auth.admin.listUsers` instead of reading
  page 1 only, so accounts and team-member emails beyond the first 1000 auth
  users are no longer silently missed.
- Added pgTAP RLS coverage for `kit_events`, `vendor_profile`, and
  `vendor_feedback` (previously untested policies).

### Added

- **paykit joins the vendor push-provisioning system as a read-only identity
  check.** Unlike qkit/loopkit, paykit's provisioning route can't safely
  activate a vendor with a default plan (payments has no safe default to
  write), so it only verifies the vendor's identity and leaves activation to
  the vendor themselves. A new `vendor_links.status = 'needs_setup'` state
  covers this: `/dashboard` and `/dashboard/pending` render it as a
  "Finish payment setup" deep-link to the kit's own dashboard instead of
  treating it as active or pending.
- **One-click vendor kit activation.** A signed-in vendor can now activate
  qkit and/or loopkit directly from the Merqo dashboard — a bulk "Activate
  all my kits" button on `/dashboard/pending` plus per-kit "Add {kit}"
  buttons on `/dashboard`'s "Ready to add" section — without visiting that
  kit's own signup page. Backed by a new server action
  (`activateKitsAction`) that fans out to each kit's new
  `POST /api/merqo/vendor-provision` route in parallel, and by
  `provisionableKits()` (`src/lib/vendor.ts`), which derives the addable-kit
  list from the live registry's actual provisioning capability
  (`merqo.products.provision_secret`), not `kits.ts`'s display tier.
- **Estimated savings panel on the vendor dashboard.** Each active kit card on
  `/dashboard` now shows an estimated dollar/hours-saved figure for the
  vendor's current plan tier, with a Pro-upgrade delta shown when the vendor
  is on Free, plus a page-level summary banner totaling the estimate across
  all of a vendor's active kits. New module `src/lib/savings.ts` holds the
  numbers — flat per-kit/per-tier assumptions, not measured per-vendor usage
  (no such data exists in the metrics pipeline), grounded in Singapore
  hawker-wage and industry-benchmark research. See
  `docs/superpowers/specs/2026-07-26-merqo-dashboard-savings-estimate-design.md`
  for the full sourcing.
- **Real admin-interaction e2e coverage.** `e2e/smoke.spec.ts`'s `authed areas`
  block now actually logs in and exercises the grant/revoke-a-kit and
  add/remove-team-member flows against a real local Supabase instance,
  instead of only render checks behind an always-skipped flag. A new CI job
  (`e2e (admin interaction)`) boots local Supabase (`supabase/config.toml`
  is new — first committed local-dev config for this repo, exposes the
  `merqo` schema), seeds a team member + addable user + test product via
  the GoTrue admin API and PostgREST, and runs the suite with
  `MERQO_E2E_AUTH=1`.
- **Cross-kit vendor feedback/NPS.** `merqo.vendor_feedback` converges
  loopkit/stockkit/paykit's identical local NPS tables via a new
  `merqo.submit_vendor_feedback` RPC. The admin feedback page now shows a
  per-kit NPS breakdown alongside Merqo hub's own NPS, plus a combined
  vendor-comments list tagged with which kit each one came from.
- **Cross-kit support inbox.** `merqo.support_messages` now accepts messages
  from any kit (not just Merqo hub itself) via a new
  `merqo.submit_support_message` RPC — a nullable `kit_slug` records which
  product a message is about (`null` stays the existing "about Merqo hub"
  meaning). The admin page shows the raw category plus which kit a message
  came from. paykit is the first kit wired up as a consumer.
- **Last-synced timestamp on each active kit card.** `/dashboard` now shows
  "As of {time ago}" as a trust signal per kit. Paired with a new per-vendor
  usage metrics section, backed by a `GET /api/merqo/vendor-metrics`
  contract kits can optionally implement — degrades gracefully to "Stats
  aren't connected here yet" for every kit today, since none implement it
  yet.
