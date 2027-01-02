# [id]

`[id]` is the vendor's account id. An account with no kits left still has its page; an unknown or malformed value is a 404. A value with `@` in it is an old email link: after the team check it redirects to the id page with its query kept, or to the list with `?no-account=1` when the address has no account. An account with no kits and no billing record (`hasVendorRecord`) may not be a vendor, so it shows a notice, a link to the list and its Activity link, with no controls. The redirect happens in the page, under `admin/loading.tsx`, so the browser receives it in the streamed response and not as an HTTP status. The title is fixed, and "All activity" links to its own Activity (`/admin/activity?vendor=<id>`).

## Purpose

One vendor's detail view in the merqo-team console: which kits they're
granted, a grant/revoke control per kit, a form to grant a new one, and —
new here — a live cross-kit "Activity" section so an ops person can see
what that vendor is actually doing on each kit without opening every kit's
own admin console separately.

## Contents

- `page.tsx` — `VendorDetailPage` (`revalidate = 0`). Team-gated
  (`requireMerqoTeam`); 404s via `notFound()` for a value that is not an account
  id or an email, and for an id with no account. Renders `@merqo/ui`'s
  `AdminVendorPage`, which fixes the order: header (status and six facts from
  `vendor-summary.ts`), Actions (grant a kit), Needs attention, the panels (Kits
  with revoke, Subscriptions, Event passes, Kit entitlements, Free trial,
  Payments, Kit activity) and the ten latest rows from `listActivity` for this
  vendor. From `xl` the panels sit in two columns (`panelsLayout="wide"`): Kits
  and the subscription panels on the left, Free trial, Payments and Kit activity
  on the right. `firstColumnPanels` counts the left group, so a change in the
  number of subscription panels keeps the split. When that log cannot be read,
  the page passes `activity: null`, so the section shows an alert with "Try
  again" (which keeps only a valid `?request=`) and the "All activity" link,
  and everything else still works. A vendor's pending plan
  request is listed under Needs attention whatever the URL says. `loading.tsx`
  is `AdminVendorPageSkeleton`, with the same two-column layout; the unknown-account view uses `ADMIN_MAIN` for the same width. Candidates are the live kits (`listLiveProducts`) the vendor is
  `active` on, plus the push-only kits (`listPushOnlyProducts`, i.e. PrintKit)
  the vendor has an entitlement sync row for. PrintKit has no grant row because
  its entitlement derives from the qkit Full tier, so the sync row is the only
  per-vendor record of it; the Kit entitlements list notes "Included with QKit
  Full, no grant needed" on the PrintKit row. The page calls `getVendorActivity()`
  (`@/lib/vendor-activity-client`) in parallel for every candidate and renders
  one `VendorActivityCard` each; the panel shows whenever there is at least
  one candidate; `?request=<id>` prefills the grant form
  from a pending request. A kit that 404s/times out or hasn't
  implemented `/api/merqo/vendor-activity` yet renders a muted "Couldn't load
  activity" card, never a thrown error. After the grant lookup succeeds the
  page calls `recordAudit(user.id, "view_vendor", vendorId, { email_hash })`,
  where `email_hash` is the first 12 hex chars of sha256 of the lowercased
  email, so the audit trail shows who opened which tenant without a second
  copy of the email.
- The browser title is the fixed word "Vendor"; the heading is the email.
- `vendor-summary.ts`: the header status, facts and attention items, from data
  the page already reads. The status is the most urgent one any kit reports;
  while a kit cannot be read, only attention, expiring or stuck is claimed.
  `vendor-summary.test.ts` covers it.
- `page.test.tsx` — also covers the subscription, event pass and push state
  sections, the prefilled request, the old-email redirect and the 404 cases (system date pinned so fixture periods stay deterministic).
  Mocked-dependency coverage: renders a card only for
  active-status kits (not waitlist) plus PrintKit when it has a sync row
  (including a vendor with no grants at all), renders no Kit activity panel
  when there are no candidates, and opens an account with no kits.
  Also asserts a kit card's incident list (with and
  without `incidents`) and that the `view_vendor` audit row is written once
  with the expected hash and never the raw email.
- `subscription-section.tsx`: `subscriptionPanels()`, the server-rendered
  Subscriptions, Event passes and Kit entitlements panels. Shows each subscription's locked price, period and
  founder window (with the kept number, for example "Founder #07"), an open request banner, the grant form, event pass minting (priced from the catalog's `priceCents`) and
  the last push per kit (status, failure kind and HTTP code, last success).
  Dates are shown in Singapore time via `formatDay`, a canceled
  or lapsed subscription reads "Period was A to B." instead of the renew hint,
  an active one past its period end reads "In grace until ..." while grace lasts (`subscriptionPhase`) and "Lapsed" after,
  and both stored cancel spellings display as "Cancelled"
  (`subscription-labels.ts`, with `subscription-labels.test.ts`).
- `status-badges.tsx`: the one status look for the page. `StateBadge({ tone, label })` wraps `@merqo/ui`'s `StatusBadge`; `statusTone` and `SYNC_BADGES` map statuses to tones. Used by subscriptions, passes, kit entitlements, kits and incidents.
- `past-rows.tsx`: client `PastRows({ noun, rows })`, a "Show N past ..." toggle over ended rows with `DataTablePager` (five a page). `reveal-button.tsx`: client `RevealButton` that hides a rarely used form (the pause form) until asked.
- `format-day.ts`: `formatDay` gives every date on the page as "17 Nov 2026" (Singapore time), with `format-day.test.ts`.
- `subscription-controls.tsx`: client controls. `GrantSubscriptionForm` (active
  plans only; a "Grant as founder" switch (on by default when it applies, locked off otherwise) and no price field; a "Replace current plan" switch when an active plan exists, period start and "Renews on" date; the founder note and a tap tooltip explaining a locked-off switch sit with the switches),
  `CancelSubscriptionButton` (confirm with a reason, then the plan runs to the end of the paid period), `RefundEndSubscriptionButton` (confirm with a reason, ends it now and records a refund; the dialog says to delete a plan order's payment in Billing),
  `MintEventPassForm`, `CancelEventPassButton`,
  `SettleEventPassButton`, `RepushButton` (confirm). All of them use the shared `AdminActionDialog` with 44px triggers; cancelling and settling a pass need a reason, and a refusal of either is also a toast, since the row can leave the page with its dialog; the grant dialog's wording comes from `grant-summary.ts`. Plan names come from `planLabel` (`qkit` shows as Pro). `subscription-controls.dom.test.tsx` covers them.
- `subscription-actions.ts`: zod-validated, team-gated server actions
  (`grantSubscriptionAction`, `cancelSubscriptionAction`, `refundEndSubscriptionAction`, `mintEventPassAction`,
  `cancelEventPassAction`, `settleEventPassAction`, `repushEntitlementsAction`). Each write is audited
  and revalidates, and all but settle push the vendor's entitlements to the kits; a grant or cancel
  that carries a `requestId` also resolves that request. A grant takes no price: it comes from `orderAmountCents`, and founder pricing from `loadFounderPricing` (`src/lib/entitlements/founder-pricing.ts`), so a tampered form cannot change them. The optional `founder` flag is an opt-out: omitted it follows what applies, `false` always grants at list price and claims no spot, `true` is rejected unless founder pricing applies. A founder renewing their own plan keeps the founder price and flag. Mint (`merqo.event-pass.mint`, medium with a strict audit), cancel pass (`.cancel`) and settle (`.settle`, both high) run through it too. Mint targets the vendor, like a grant, and fixes the pass id before writing so the row names it as `pass_id`; cancel and settle target the pass. Cancel sets `cancel_at_period_end` (Pro until the period end, then Free, no grace). `refundEndSubscriptionAction` ends the plan at once; Merqo moves no money. Grant (`merqo.subscription.grant`), cancel (`.cancel`), refund (`.refund-end`) and re-push (`merqo.entitlements.repush`) run through `runAdminAction`: grant, cancel and refund save a started row before writing and change nothing if they cannot, and cancel and refund need a reason. Input and vendor or ownership checks come first, so a refused request is not logged. The writes that follow a grant or cancel (closing a replaced plan, resolving a request; `subscription-follow-ups.ts`) get one row each naming the parent subscription (a resolve is `merqo.subscription-request.resolve`, written after the change and never able to fail it). Nothing after the write can turn a result into a failure: a grant that leaves the old plan open succeeds with a `warning` and logs `old_plan_still_open`, or `old_plan_unconfirmed` when the plans could not be read. A plan switch ends the old row at once (`endSubscriptionNow`). A full founder cap shows "All 20 founder slots are taken." and a closed offer "The founder offer has closed." A mint, cancel or settle whose write throws is read back first, because it may have committed: a saved change is reported as a success, an unsaved one as "Could not save that. Try again.", and when that cannot be told staff are asked to check the pass list before trying again, and for a mint or cancel the kits are synced anyway. `subscription-actions.test.ts` covers them.
- Event pass settle: for an active pass that has ended, `subscription-section.tsx`
  shows the cups read live from QKit (`getEventPassUsage`, loaded in `page.tsx`),
  the flat price, prepaid and top-up due, with a `SettleEventPassButton`. Usage
  unavailable shows that and disables the button; a pass still running shows
  cups so far; a settled pass shows its recorded figures.
  `settleEventPassAction` works out the top-up server-side from the stored pass
  and the plan price (cups do not change it), marks the pass settled and audits
  `merqo.event-pass.settle`. merqo charges nobody. The
  top-up comes from `eventPassTopUpCents`, shared by the section and the action.
  `subscription-section.dom.test.tsx` covers the view.
- A "Payments" panel on `page.tsx` reuses `../../billing/payment-form.tsx` (prefilled with this vendor) and `payment-list.tsx` to record and list this vendor's payments through `listVendorPayments`.
- `trial-section.tsx`, `trial-controls.tsx`, `trial-actions.ts`: the "Free trial" panel (status, days left, PayNow/UEN field (spaces stripped and uppercased before validation) that re-runs the match, "Check first order", and "Override and start trial") and its zod-validated, team-gated actions on `runAdminAction`. Check first order runs at once and logs only a check that was not refused; saving the UEN is confirmed; the override asks for one reason (3 to 500 characters) in its dialog, which is saved on the trial and in the log. A running trial is refused without calling the store, which cannot tell it from a new override. An override that throws is read back, and counts as saved only if the trial carries the reason sent. Save needs a valid PayNow/UEN, and Check first order and override reject an invalid one; a visible hint says why. `trial-actions.test.ts`, `trial-controls.dom.test.tsx` and `trial-section.dom.test.tsx` cover them.
- `vendor-activity-card.tsx` — `VendorActivityCard({ slug, result, now })`.
  `!result.ok` renders a compact muted card ("Couldn't load activity from
  <slug>"); a kit reporting `active: false` renders "No activity yet";
  otherwise a `StatusBadge` (skipped entirely when `status` is `null` —
  e.g. LoopKit, which has no per-vendor health concept yet), the kit's `metrics` rows via `@merqo/ui`'s `StatTile`, and a
  relative "last activity" timestamp, with `IncidentList` between them.
- `incident-list.tsx` — `IncidentList({ incidents, recent, now })` and
  a module-private `INCIDENT_LABELS` (human label per `IncidentKind` from
  `@merqo/ui/contracts`). Renders "Incidents (last 72 h)": each kind with a
  count badge and relative last time, then `recent` entries as reference id
  plus code. "No incidents in the last 72 hours" when both are empty or
  missing (a kit that does not report incidents yet).
- `incident-list.dom.test.tsx` — labels, counts, relative time, recent ref
  and code, and both empty-state cases.
- `vendor-activity-status-config.ts` — the shared `StatusBadge` `config`
  for the 6-value cross-kit `VendorActivityStatus` union (from
  `@merqo/ui/contracts`)
  (`attention`/`expiring`/`stuck`/`quiet`/`new`/`healthy`), mapped onto
  merqo's own semantic tokens — unlike each kit's own status-badge (which
  maps onto that kit's own brand tokens), this is merqo's single console,
  so every card reads consistently regardless of which kit it's reporting
  on.

The way back to the vendor list is the template's "All vendors" link.

## Parent

[admin](../../README.md)

## Boundary and coverage

The page validates its grant lookup through team-gated helpers. Tests verify that only active grants trigger kit activity calls, while missing grants use the not-found path; failed activity reads do not invent successful metrics.

The re-push toast reports "Updated N kits" and "N kits could not be updated. Try again.", with singular forms for one kit.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

Server Actions here return the shared `ActionResult` from `@merqo/ui/kit-api`.

Empty states use the shared `EmptyState size="compact"` from `@merqo/ui`; there is no local dashed box.

Pause, plan-change and scheduled-downgrade controls (`lifecycle-actions.ts`, `lifecycle-controls.tsx`, `subscription-lifecycle.tsx`) show only on active `admin_manual` subscriptions. Each runs through `runAdminAction` and confirms in the shared `AdminActionDialog`: pause is high (a reason, saved on the pause row up to 200 characters and in full in the log), end pause and drop scheduled change are medium, and upgrade and schedule downgrade are medium with a strict audit. A pause or plan change that is already saved stays successful if the entitlement push fails. Forms are emptied, and the confirmed plan released, only once the dialog has closed (`useAfterClose`). An upgrade that leaves the old plan open cancels the new one; if the old plan cannot be read back, both are left and logged. The pro-rata amount owed is shown here and never to the vendor. A scheduled downgrade is applied by the existing renew action in `subscription-actions.ts`, which ends grace.

Money shows through `formatMoney` and relative times through `RelativeTime` (`@/components/relative-time`, a client wrapper over `Timestamp` from `@merqo/ui`, which breaks when rendered from a server component); there are no local copies of either.

The grant form parses the price with `parseDollarsToCents` and rejects a blank or malformed price in the browser; `grantSubscriptionAction` still validates `priceCents` as a non-negative integer. Event passes start at `startOfSgDay`.

Change-plan stays a local small `Button`, because `AsyncSubmitButton` has no size prop and would be taller than the small select beside it.

Small labels use `text-xs`, the 12px floor, not an arbitrary size below it.

The no-account notice and action errors say "Merqo account" with the brand capitalised.
