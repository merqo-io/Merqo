# dashboard/(app)

## Purpose

The vendor's Overview and kit-discovery home — `/dashboard`, open
to every signed-in user (a route group purely to keep the layout shell and
its own segment out of the URL path). Gated one level up by
`dashboard/layout.tsx`'s `requireVendorSession()` call (signed-in only). A
user with no kits gets a "pick a kit to get started" hero above the discovery
section; otherwise the page shows today's sales, a To do list, coming
bookings and the kit cards.

## Contents

- `layout.tsx` — `DashboardLayout`. Resolves the signed-in vendor/team
  context via `requireVendorSession()` (signed-in only — team members reach
  here via the account-menu switch link and get a "Go to admin" item back),
  renders the sticky header (`@/components/dashboard-nav.tsx`, one "Overview" nav link, wrapping `@merqo/ui`'s
  `DashboardNav`, with a kit switcher from `getSwitchKits`), ends with the
  landing `Footer` (no sign-in link), and mounts `DashboardTour` with the vendor's
  `dashboard_prefs.tour_seen_at` threaded through as `seen`. Also, if
  `tour_seen_at` is unset, calls `@/lib/tour-prefs`'s `stampTourSeen`
  directly, synchronously, as part of this request, before returning JSX —
  the server-side supplement to the onboarding-tour "stamp on start" fix; see
  `src/lib/README.md` and `tour-actions.ts` below for why the client-fired
  path alone isn't reliable.
- `layout.test.tsx` — RTL coverage: logo link, account menu rendering, the
  admin switch link for a team member, the tour's replay button, and that
  `stampTourSeen` fires when `tour_seen_at` is null/missing and never fires
  once it's already set.
- `page.tsx` — `DashboardPage` (`revalidate = 0`, tab title "Overview").
  Re-syncs the vendor's kit grants (`syncVendorKits`, throttled), computes
  savings, and starts one `fetchVendorMetrics` request per kit (push-only kits
  included; 5 s timeout, or the 2 s default for a vendor with no kit of their
  own, whose page waits on the push-only answer). The overview and the cards share those promises and
  read them with `use()` inside Suspense, so the page streams before the kits
  answer. Order: headline, `OverviewLists`, "Your kits" (`data-tour="kit-cards"`),
  the "Explore more kits" discovery section and `PlanOrdersSection`. A push-only
  kit (PrintKit) has no `vendor_links` row, so its card joins the grid only when
  its metrics call succeeds with at least one metric, and it then leaves the
  discovery section. Only a vendor with no linked kit waits for that answer,
  to choose between the overview and the "Pick a kit" hero.
- `overview.tsx` — `OverviewHeadline` (the `h1`: today's sales, "No sales yet
  today", the setup title, a missing-kit total or "isn't answering"),
  `OverviewLists` (setup steps, To do, Coming up, "Try again") and their
  skeletons. The rules live in `@/lib/vendor-overview`.
- `overview-rows.tsx` — `OverviewSection`, `LinkRow` and `StepRow`: whole-row
  links into the kit, built on `@merqo/ui`'s `Item`.
- `try-again-button.tsx` — re-fetches the page with `router.refresh()`.
- `page.test.tsx` — RTL coverage of the page's kit-grouping and re-sync
  behavior. Kit `app_url` fixtures use the `*.merqo.io` production hosts.
- `overview.test.tsx` — RTL coverage of each overview state and of one fetch
  per kit.
- `loading.tsx` — skeleton shown while `page.tsx`'s data resolves.
- `savings-summary.tsx` — `SavingsSummary({ totals })`: the page-level total
  of the per-card savings estimates, with an `InfoTooltip` (`@merqo/ui`)
  explaining the estimate's basis. The Pro line is a neutral estimate
  ("Est. +S$X more with Pro features"), not a purchase prompt, because merqo
  is a free pilot.
- `vendor-kit-card.tsx` — `VendorKitCard({ tile, savings, metrics, now, hasOwnPlan })`:
  one active kit's card — plan badge (the tier merqo derived, not one the kit reported; labelled via `tierLabel`, so `qkit` shows as Pro), per-kit savings line (same
  `InfoTooltip` from `@merqo/ui`), `VendorMetricList` (in its own Suspense
  boundary when `metrics` is still a promise), and the
  `UpgradeButton`/`DowngradeButton` pair. `hasOwnPlan={false}` (push-only
  kits, whose entitlement comes with the QKit plan) drops the plan badge and
  both buttons.
- `upgrade-button.tsx` / `downgrade-button.tsx` — `UpgradeButton`/
  `DowngradeButton({ slug })`: file an upgrade or cancel request for
  one kit via `requestUpgrade`/`requestDowngrade`; the request lands in the
  merqo admin Requests queue, and the team resolves it. Inline (no toast)
  success/error feedback; `DowngradeButton` confirms through `@merqo/ui`'s
  `ConfirmDialog`, which shows a failed request inside the dialog. These controls intentionally retain their own inline feedback rather than the destructive admin confirmation contract.
- `plan-orders-section.tsx` / `pay-by-paynow-button.tsx` — `PlanOrdersSection`
  (server) lists the plans a vendor can pay for by catalog name ("Pro", "Event Pass") with "Pay monthly" and "Pay yearly" buttons (founder prices while the vendor is founder-eligible or renewing a founder plan; the "Limited spots" line, no count, only for a new claim) or the per-event amount, and
  the vendor's open orders (a rejected one reads "Payment not found" until a newer
  order for that plan) and what their granted orders still give them
  (one line per grant: "Event Pass active until <date>", "Pro, yearly, active until <date>",
  or renewal due, paused or ended by phase; ended passes drop
  out. A plan the vendor holds shows its renewal state, with no pay buttons more than 7 days
  before the end or while paused or scheduled to change and a running Event Pass shows "Running" instead of a buy button, dates in
  Singapore time, see `plan-orders-section.dom.test.tsx`); `PayByPayNowButton` calls `startPlanOrderAction` and
  goes to the pay page. Renders nothing unless `PLAN_ORDERS_ENABLED=true`.
  `pay-by-paynow-button.dom.test.tsx` covers its redirect, error and fallback states.
- `vendor-metric-list.tsx` — `VendorMetricList({ result, now })`: renders a
  kit's headline metric (in the "Harbour Control" theme's amber `text-gold-text` "value
  moment" accent, as of 2026-08-19) plus supporting figures as `Badge`s
  (three shown, the rest behind a "Show N more" toggle from
  `@/components/dashboard/show-more-list`), or a graceful "not connected yet" message when the kit has no metrics
  endpoint or is unreachable.

## Connectivity

`layout.tsx` wraps `page.tsx` and every route in this group. `page.tsx`
composes `savings-summary.tsx`, `vendor-kit-card.tsx` (which itself renders
`vendor-metric-list.tsx` and the upgrade/downgrade buttons), and the shared
`@/components/dashboard/` discovery cards. See `src/components/README.md`
for `AccountMenu`/`DashboardTour`'s `@merqo/ui` wiring.

## Parent

See the repo root [README.md](../../../../README.md) for the full `src/app/`
layout.

## Boundary and coverage

The layout reads preferences with the authenticated user ID and uses the session client for the initial tour stamp. The write is best-effort cosmetic state, not a guaranteed durable record: database errors are logged without breaking the page. Tests assert authenticated ownership and first-visit behavior.

`page.tsx` loads the products registry through `loadLiveProducts`, which returns an empty list when the read fails.

## Loading skeleton

`loading.tsx` is a `role="status"` region with `aria-busy`, an `sr-only` label and a reduced-motion fallback. `page.tsx` and `loading.tsx` both wrap their content in `PageContainer` from `@merqo/ui` at the default `full` width, so the skeleton and the page line up. The `(app)` layout already caps the page at `max-w-7xl`, and `src/app/dashboard/page-width.test.ts` fails on any literal `max-w-*` class in these files.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

The vendor kit card labels a plan with the shared `tierLabel` from `@merqo/ui`.

## Account menu label

`layout.tsx` loads the vendor profile and passes `accountLabel(user, profile.stall_name)` to the header, so the menu shows the stall name (falling back to display name, then the email local part).

Money shows through `formatMoney` and relative times through `RelativeTime` (`@/components/relative-time`, a client wrapper over `Timestamp` from `@merqo/ui`, which breaks when rendered from a server component); there are no local copies of either.

The kit card outline is a `ring-1 ring-foreground/5` token ring, and its badges are the shared `Badge` (`gold` for a paid plan, `success` for active).

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`. `loading.tsx` uses `Skeleton` and the shared `ListSkeleton`.

Small labels use `text-xs`, the 12px floor, not an arbitrary size below it.

During a festival run the layout adds the shared festive decorations: `FestiveStrip` under the nav, `FestiveBackdrop` as the last child of `<main>` (a flex column so the pattern can fill a short page, a block in print; on wide screens the pattern also runs down both side margins) and, through the nav's `now` prop, the ornament beside the wordmark and the account menu's "Festive decorations" choice. One server instant feeds all three so the server HTML already holds them. Outside a run nothing is rendered.
