# dashboard/(app)

## Purpose

The vendor dashboard's overview and kit-discovery home — `/dashboard`, open
to every signed-in user (a route group purely to keep the layout shell and
its own segment out of the URL path). Gated one level up by
`dashboard/layout.tsx`'s `requireVendorSession()` call (signed-in only). A
user with no kits gets a "pick a kit to get started" hero above the discovery
section; one or more kits gets the savings + per-kit overview.

## Contents

- `layout.tsx` — `DashboardLayout`. Resolves the signed-in vendor/team
  context via `requireVendorSession()` (signed-in only — team members reach
  here via the account-menu switch link and get a "Go to admin" item back),
  renders the sticky header (`@/components/dashboard-nav.tsx`, one "Kits" nav link, wrapping `@merqo/ui`'s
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
- `page.tsx` — `DashboardPage` (`revalidate = 0`, tab title "Kits"; header is eyebrow, display h1 and a one-line summary). Re-syncs the vendor's kit
  grants (`syncVendorKits`, throttled) so a kit added elsewhere shows up
  without a fresh login, computes savings (`computeVendorSavings`) and per-kit
  live metrics (`fetchVendorMetrics`, push-only kits included, in parallel), and renders — urgency-first, directly
  under the `h1` — a merged "Needs your attention" band (requested +
  needs-setup kits, admin overview's colored-row treatment), then the
  active-kit grid (`VendorKitCard`, wrapped in a `data-tour="kit-cards"`
  section — the dashboard tour's "your kits" spotlight target, see
  `src/components/README.md`'s `tour-steps.ts` entry), then a
  `border-t`-divided "Explore more kits" / "Complete your toolkit"
  discovery section (`KitDiscoveryCard` +
  `ActivateKitsButton`). When the vendor has no kits at
  all, the `h1` block is a "pick a kit to get started" hero with the bulk
  `ActivateKitsButton`, and the savings/overview are skipped. A push-only kit
  (PrintKit) has no `vendor_links` row, so its tile joins the active grid and
  the connected count only when its metrics call succeeds with at least one
  metric, and it then leaves the discovery section. A failed push-only registry
  read (`listPushOnlyProducts`) or metrics call just hides the tile.
- `page.test.tsx` — RTL coverage of the page's kit-grouping and re-sync
  behavior. Kit `app_url` fixtures use the `*.merqo.io` production hosts.
- `loading.tsx` — skeleton shown while `page.tsx`'s data resolves.
- `savings-summary.tsx` — `SavingsSummary({ totals })`: the page-level total
  of the per-card savings estimates, with an `InfoTooltip` (`@merqo/ui`)
  explaining the estimate's basis. The Pro line is a neutral estimate
  ("Est. +S$X more with Pro features"), not a purchase prompt, because merqo
  is a free pilot.
- `vendor-kit-card.tsx` — `VendorKitCard({ tile, savings, metrics, now, hasOwnPlan })`:
  one active kit's card — plan badge (the tier merqo derived, not one the kit reported; labelled via `tierLabel`, so `qkit` shows as Pro), per-kit savings line (same
  `InfoTooltip` from `@merqo/ui`), `VendorMetricList`, and the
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
  the vendor's open orders and what their granted orders still give them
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

During a festival run the layout adds the shared festive decorations: `FestiveStrip` under the nav, `FestiveBackdrop` as the last child of `<main>` (a flex column so the pattern can fill a short page, a block in print) and, through the nav's `now` prop, the ornament beside the wordmark and the account menu's "Festive decorations" choice. One server instant feeds all three so the server HTML already holds them. Outside a run nothing is rendered.
