# [email]

## Purpose

One vendor's detail view in the Merqo-team console: which kits they're
granted, a grant/revoke control per kit, a form to grant a new one, and —
new here — a live cross-kit "Activity" section so an ops person can see
what that vendor is actually doing on each kit without opening every kit's
own admin console separately.

## Contents

- `page.tsx` — `VendorDetailPage` (`revalidate = 0`). Team-gated
  (`requireMerqoTeam`); 404s via `notFound()` if the email has no grant at
  all. Renders the existing Kits list + Grant form, plus a new Activity
  section: for every kit slug the vendor is `active` on (from
  `getVendorGrant`), calls `getVendorActivity()`
  (`@/lib/vendor-activity-client`) in parallel against the live kit
  registry (`listLiveProducts`), and renders one `VendorActivityCard` per
  successful result. When the vendor has a Merqo account (`findVendorId`) it
  also renders `SubscriptionSection`; `?request=<id>` prefills the grant form
  from a pending request. A kit with no grant, a kit that 404s/times out, or a
  kit that hasn't implemented `/api/merqo/vendor-activity` yet all just
  render no card — never an error state. After the grant lookup succeeds the
  page calls `recordAudit(user.id, "view_vendor", null, { email_hash })`,
  where `email_hash` is the first 12 hex chars of sha256 of the lowercased
  email, so the audit trail shows who opened which tenant without a second
  copy of the email.
- The page sets its browser title to the vendor email via `generateMetadata`,
  shows the shared admin header (Admin eyebrow, email heading, one-line
  description) and uses the dashed-card empty state for no kits and for a
  vendor without a Merqo account.
- `page.test.tsx` — also covers the subscription, event pass and push state
  sections, the prefilled request, and a vendor with no Merqo account.
  Mocked-dependency coverage: renders a card only for
  active-status kits (not waitlist), renders no Activity section at all
  when the vendor has zero active kits, and calls `notFound()` when the
  grant doesn't exist. Also asserts a kit card's incident list (with and
  without `incidents`) and that the `view_vendor` audit row is written once
  with the expected hash and never the raw email.
- `subscription-section.tsx`: server-rendered Subscriptions, Event passes and
  Kit entitlements sections. Shows each subscription's locked price, period and
  founder window (with the kept number, for example "Founder #07"), an open request banner, the grant form, event pass minting (priced from the catalog's `priceCents`) and
  the last push per kit (status, failure kind and HTTP code, last success).
  Dates are shown in Singapore time (`sgDayKey`), a canceled or lapsed
  subscription reads "Cancelled. Period was A to B." instead of the renew hint,
  and both stored cancel spellings display as "Cancelled"
  (`subscription-labels.ts`, with `subscription-labels.test.ts`).
- `subscription-controls.tsx`: client controls. `GrantSubscriptionForm` (active
  plans only, price defaulting from the catalog via `annualCents` for annual,
  founder switch locked at 0 slots left (turning it on selects the annual interval and ten months of the plan price, S$199 for Pro), a "Replace current plan" switch when an active plan exists, period start and renewal anchor),
  `CancelSubscriptionButton`, `MintEventPassForm`, `CancelEventPassButton`,
  `RepushButton`. Plan names come from `planLabel` (`qkit` shows as Pro). `subscription-controls.dom.test.tsx` covers them.
- `subscription-actions.ts`: (founder plans come from `FOUNDER_PLANS` in `src/lib/entitlements/founder.ts`) zod-validated, team-gated server actions
  (`grantSubscriptionAction`, `cancelSubscriptionAction`, `mintEventPassAction`,
  `cancelEventPassAction`, `repushEntitlementsAction`). Each write is audited,
  pushes the vendor's entitlements to the kits and revalidates; a grant or cancel
  that carries a `requestId` also resolves that request. A founder grant needs the `qkit` or `all_access` plan ("Founders need a Pro
  subscription."), and a full founder cap shows "All 20 founder slots are taken." and a closed offer "The founder offer has closed." `subscription-actions.test.ts` covers them.
- Event pass settle: for an active pass that has ended, `subscription-section.tsx`
  shows the cups read live from qkit (`getEventPassUsage`, loaded in `page.tsx`),
  the flat price, prepaid and top-up due, with a `SettleEventPassButton`. Usage
  unavailable shows that and disables the button; a pass still running shows
  cups so far; a settled pass shows its recorded figures.
  `settleEventPassAction` re-reads cups server-side, stores the figures, marks
  the pass settled and audits `settle_event_pass`. Merqo charges nobody. The
  top-up comes from `eventPassTopUpCents`, shared by the section and the action.
  `subscription-section.dom.test.tsx` covers the view.
- A "Payments" panel on `page.tsx` reuses `../../billing/payment-form.tsx` (prefilled with this vendor) and `payment-list.tsx` to record and list this vendor's payments through `listVendorPayments`.
- `trial-section.tsx`, `trial-controls.tsx`, `trial-actions.ts`: the "Free trial" panel (status, days left, PayNow/UEN field that re-runs the match, "Check first order now", and "Override and start trial" with a required reason) and its zod-validated, team-gated actions. `trial-actions.test.ts` and `trial-section.dom.test.tsx` cover them.
- `vendor-activity-card.tsx` — `VendorActivityCard({ slug, result, now })`.
  Renders nothing when `!result.ok` or the kit reports `active: false`;
  otherwise a `StatusBadge` (skipped entirely when `status` is `null` —
  e.g. loopkit, which has no per-vendor health concept yet), the kit's `metrics` rows via `@merqo/ui`'s `StatTile`, and a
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

The page header's way back to the vendor list is `@merqo/ui`'s `BackButton`, given `next/link`.

## Parent

[admin](../../README.md)

## Boundary and coverage

The page validates its grant lookup through team-gated helpers. Tests verify that only active grants trigger kit activity calls, while missing grants use the not-found path; failed activity reads do not invent successful metrics.

The re-push toast reports "Updated N kits" and "N kits could not be updated. Try again.", with singular forms for one kit.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

Server Actions here return the shared `ActionResult` from `@merqo/ui/kit-api`.

Empty states use the shared `EmptyState size="compact"` from `@merqo/ui`; there is no local dashed box.

Pause, plan-change and scheduled-downgrade controls (`lifecycle-actions.ts`, `lifecycle-controls.tsx`, `subscription-lifecycle.tsx`) show only on active `admin_manual` subscriptions. The pro-rata amount owed is shown here and never to the vendor. A scheduled downgrade is applied by the existing renew action in `subscription-actions.ts`, which ends grace.

Money shows through `formatMoney` and relative times through `RelativeTime` (`@/components/relative-time`, a client wrapper over `Timestamp` from `@merqo/ui`, which breaks when rendered from a server component); there are no local copies of either.

The grant form parses the price with `parseDollarsToCents` and rejects a blank or malformed price in the browser; `grantSubscriptionAction` still validates `priceCents` as a non-negative integer. Event passes start at `startOfSgDay`.

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`. The mint-event-pass button is the shared `AsyncSubmitButton`; change-plan stays a local small `Button`, because `AsyncSubmitButton` has no size prop and would be taller than the small select beside it.

The page test pins the clock with fake timers so date-dependent output (subscription periods, relative times) does not drift with the real date.
