# admin

## Purpose

The merqo-team operator console — cross-kit revenue/activation overview, vendor
kit-access management, team membership, product health, the shared
support/feedback inbox, and the admin-audit trail. Every route under this
folder is gated by `requireMerqoTeam()` (via `layout.tsx`).

## Contents

- `layout.tsx` — `AdminLayout`, the server-component gate for the whole `/admin`
  subtree: calls `requireMerqoTeam()` once so child pages can re-derive the user
  cheaply, resolves `canSwitch` (whether the signed-in team member also has an
  active vendor kit, via `hasActiveVendorAccess`) and the account's
  email/avatar, the `planOrdersEnabled()` flag and the landing `Footer` (no
  sign-in link) to `AdminFrame`.
- `admin-frame.tsx` — client wrapper over `@merqo/ui`'s `AdminShell`: the tabs
  are `adminTabs(admin)` from `@/lib/admin-manifest` (Plan orders only while the
  flag is on) and the account slot holds the shared `AccountMenu`, wired by
  `accountMenuProps` from `@/components/dashboard-nav`. It hides the header,
  tab bar and footer when printing.
- `contract.test.ts` — holds the folder to the shared admin standard
  (`checkAdminContract`); `health/` is the one folder with no tab.
- `page.tsx` — `AdminOverviewPage` (`revalidate = 0`), laid out by
  `@merqo/ui`'s `AdminOverview`. Needs attention lists flagged vendors (with
  the reason per kit), waitlisted vendors, open support messages (with their
  Resolve button) and pending upgrade requests; each sort shows five rows and
  then links to the full list. Support messages past the fifth are paged in a
  section below, since no other page holds them. Key numbers each name their
  period. The Products panel holds `StatusBanner` and `ProductGrid`, and the
  onboarding counts are shortcuts. A failed read shows as an error or
  "Unavailable", never as zero; a failed push-only registry read only drops
  that kit's card.
- `attention-items.tsx` — `attentionItems()`, the loaded data mapped to the
  attention rows.
- `support-message-row.tsx` — `SupportMessageRow`, a message's kit, category,
  body and Resolve button.
- `paged-list.tsx` — client pager over keyed children.
- `product-grid.tsx` — `ProductGrid`, the `ProductTile` list; its wide-screen
  basis keeps a tile from stretching across a row by itself.
- `product-tile.tsx`, `product-health-badge.tsx`, `status-banner.tsx` — one
  kit's numbers, its health badge and the all-kits status line.
- `page-width.ts` — `ADMIN_WIDTH`, the page width the staff tabs share
  (`@merqo/ui` does not export its own).
- `confirm-admin-action.tsx` — adapts admin server-action results to `ConfirmDialog`; `destructive` (default on) paints the confirm button red, `body`, `consequence` and `open`/`onOpenChange` pass through for forms inside the dialog.
- `confirm-admin-action.dom.test.tsx` — also pins that the page behind an open confirm dialog is hidden from role queries until the action succeeds, which the e2e specs rely on.
- `page.test.tsx` — mocked-dependency coverage of the overview: attention
  reasons and links, metric values and periods, shortcuts, empty and failed
  states, and the metrics-before-tenant-health order.
- `loading.tsx` — `AdminOverviewSkeleton`, for `page.tsx` and any child route
  without its own.
- `actions.ts` — `"use server"` module; `resolveSupportMessageAction(id)` marks
  a hub-level `support_messages` row resolved (team-gated, writes via the
  service client, revalidates `/admin`) and calls `recordAudit()`
  (`@/lib/admin`) after a successful write (`resolve_support_message` — see
  `activity/page.tsx` below for where it surfaces).
- `actions.test.ts` — mocked `requireMerqoTeam`/`createServiceClient`/
  `recordAudit`/`revalidatePath` coverage for the action above: happy path
  (asserting the `recordAudit` call).
- `onboarding-funnel.tsx` — `onboardingShortcuts()`, the Waitlisted, Granted
  and Using counts as overview shortcuts. Deliberately shows no stage-to-stage
  conversion percentage — the three counts are distinct, non-narrowing
  populations (`using` can exceed `granted` by design, per
  `OnboardingCounts`' own contract in `src/lib/funnel.ts`), so a "% of
  previous stage" figure would misrepresent the data rather than just round
  it oddly.
- `page.tsx` fetches kit metrics before tenant health so the per-vendor kit
  calls cannot inflate metric latency and mark healthy kits lagging; push-only
  kits (PrintKit) get a tile but are left out of the banner and totals.
- `product-tile.tsx` — `ProductTile({ name, result, now })`. One kit's card on
  the overview grid: health badge (reporting/lagging/down), revenue/active-
  vendor figures, and GMV/signups/pro-vendor/orders chips with a 7d trend
  arrow labelled "vs prior 7d"; renders an "Unavailable"/"Auth error"/"Bad response" placeholder when
  `result.ok` is false.
- `status-banner.tsx` — `StatusBanner({ reporting, lagging, down })`. Single-
  line, color-coded, icon-led summary of ecosystem-wide product health. The
  lagging state uses `text-gold-text`, not `gold-foreground` (navy, for solid
  gold only), so it stays readable on the gold tint in dark mode.
- `support-message-row.tsx` — `SupportMessageRow({ message })`. One row in the
  "Needs attention" support-message list; shows which kit a message came from
  (`kit_slug`, `null` renders as "merqo") plus category and body. The kit badge
  is sized in rem so the text-size setting scales it.
- `resolve-support-message-button.tsx` — `ResolveSupportMessageButton({ id })`
  client component; calls `resolveSupportMessageAction` in a transition and
  toasts on failure.
- `feedback/` — sub-route: per-kit NPS/CSAT breakdown plus a combined,
  kit-tagged vendor-comments list, backed by `merqo.vendor_feedback`.
- Empty lists across these routes (activity log, feedback, overview and
  products, requests, vendors, vendor detail) render the shared `@merqo/ui`
  `EmptyState size="compact"` rather than hand-written dashed boxes.
- `products/` — sub-route: product/kit registry health list
  (`product-health-card.tsx`) plus the per-tenant incident table across kits
  (`tenant-health-section.tsx`, built from `getTenantHealth()`).
- `health/` — redirects to `products/`.
- `team/` — sub-route: add/remove merqo-team members (`add-team-form.tsx`,
  `remove-member.tsx`, server `actions.ts`). Both actions call
  `recordAudit()` after a successful write (`add_team_member`,
  `remove_team_member`) — `add_team_member`'s `target_id` is the newly
  added member's own user id (returned by `addTeamMemberByEmail()`), not
  the acting admin's.
- `vendors/` — sub-route: vendor list + per-vendor (`[email]/`) kit-access
  grant/revoke management (`grant-form.tsx`, `revoke-button.tsx`, server
  `actions.ts`). Both actions call `recordAudit()` after a successful write
  (`grant_kit_access`, `revoke_kit_access`) — vendors are email-keyed with
  no stable uuid at grant time, so `target_id` is `null` and the vendor
  email + kit slug travel in `detail` instead. `[email]/page.tsx` also
  renders an "Activity" section — one card per kit the vendor is `active`
  on, pulled live via `getVendorActivity()` (`@/lib/vendor-activity-client`),
  each card carrying that kit's 72-hour incident list. Opening the page
  records a `view_vendor` audit row with only an email hash. The vendors page
  header shows "Founder slots left: N of 20". `[email]/` also holds the
  subscription card, event pass minting and per-kit push state, all audited
  (`grant_subscription`, `cancel_subscription`, `mint_event_pass`,
  `cancel_event_pass`, `repush_entitlements`, `resolve_subscription_request`).
  See `[email]/README.md`.
- `requests/` — sub-route: the queue of plan changes vendors asked for from
  their dashboard; resolve on the vendor page or decline. See
  `requests/README.md`.
- `billing/` — sub-route (`page.tsx`, `billing-form.tsx`, `actions.ts`, tests):
  `BillingPage` (`revalidate = 0`) shows the founder offer: state (open, or closed
  by date or by 20 founders), spots left, the close date (billing open date plus
  60 days) and the founder price (from the plan catalog: S$149/yr or S$14.90/mo, admin only). `BillingOpenForm` sets or
  clears the billing open date through `setBillingOpensAtAction` (Zod-validated,
  a Singapore calendar day, service-role write to `merqo.billing_config`,
  audited as `set_billing_opens_at`). Later billing settings belong on this page.
- `plan-orders/` — sub-route behind `PLAN_ORDERS_ENABLED` (404 when off; a link
  appears on `billing/` only when on): lists recent PayNow plan orders with a
  "Check payment" button (reconciles with PayKit and grants once confirmed) and
  Cancel for unpaid ones. Both actions are team-gated and audited
  (`check_plan_order`, `cancel_plan_order`). See `plan-orders/README.md`.
- `print-jobs/` — sub-route: read-only list of recent PrintKit print jobs across
  vendors with 24h counts and stuck-job highlighting; linked from the admin
  nav. See `print-jobs/README.md`.
- `activity/` — sub-route: the filtered, paged audit log on `@merqo/ui`'s
  `AdminActivityPage`, read by `@/lib/admin-activity`. See
  `activity/README.md`.

## Connectivity

`layout.tsx` wraps every route below it (including `feedback/`, `products/`,
`team/`, `vendors/`, and `activity/`) and is the only place the
`requireMerqoTeam()` gate and header data-resolution live; every real
mutating action across those sub-routes calls `recordAudit()`, except this
folder's `actions.ts`, which runs through `runAdminAction`
(`@/lib/admin-runner`); `activity/page.tsx` is where those rows surface. The tab
bar highlights whichever sub-route is active. `page.tsx` is the overview dashboard, built
from this folder's own components (`StatusBanner`, `OnboardingFunnelView`,
`ProductTile`, `SupportMessageRow`) plus `@merqo/ui`'s `StatCard`. `actions.ts` is called by
`resolve-support-message-button.tsx`, which client components trigger via
`useTransition` then `router.refresh()`.

See the repo root [README.md](../../../README.md) for the full `src/app/`
layout and how this console fits the rest of merqo.

## Shared presentation and confirmations

ProductTile and ProductHealthCard use ProductHealthBadge for consistent health labels. Their business and operational diagnostics remain distinct. RemoveMember and RevokeButton delegate their dialog state to ConfirmAdminAction, a thin adapter that maps the server actions' `{ success, error }` result onto `@merqo/ui`'s `ConfirmDialog` (failures show inline in the dialog); each adapter retains its own action arguments. Pending operations block dismissal, returned errors and rejected requests keep the confirmation available for retry, and successful operations close it.

Every page and action is gated by `requireMerqoTeam()`, which also requires a verified second factor (`aal2`); a password-only session is redirected to `/mfa`.

## Loading skeleton

`loading.tsx` renders a `role="status"` region with `aria-busy` and an `sr-only` label; its pulsing blocks use `motion-reduce:animate-none`.

Admin pages share one header pattern (Admin eyebrow, display title, one-line description) and set per-route browser titles via `metadata`.

Admin action errors use plain copy ("Could not ... Try again.") with no em dashes.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

Server Actions here return the shared `ActionResult` from `@merqo/ui/kit-api`.

## Account menu label

The admin header passes the signed-in email as `accountLabel`; the stall-name label applies to the vendor dashboard only.

Money shows through `formatMoney` and relative times through `Timestamp`, both from `@merqo/ui`; there are no local copies of either.

Admin badges use the shared `Badge`; the red status treatment is the `soft-destructive` variant.

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`. `loading.tsx` is built from `Skeleton`, `StatTileSkeleton` and `ListSkeleton`, with the pulsing blocks hidden from assistive tech under the one `role="status"` region. The "no product is reporting" notice on the overview and the unreachable product tile are the shared `EmptyState`.

`product-tile.tsx`: an unreachable product keeps its name as an `h3` with the status badge beside it (outside the heading), and the compact `EmptyState` below says no live metrics.

Small labels use `text-xs`, the 12px floor, not an arbitrary size below it.

Kit names shown in admin dropdowns and tables come from `merqo.products.name`, which migration 0058 sets to the short form (QKit, LoopKit); the admin text uses "Merqo" capitalised.

- `paged-list.tsx` and `paged-list.dom.test.tsx`: `PagedList`, 20 keyed children per page with the `@merqo/ui` `DataTablePager`; remount with a new `key` to return to page 1. Every admin list that can grow (vendors, payments, requests, plan orders, team, feedback comments, overview support and waitlist cards) renders through it. `layout.tsx` also adds Plan orders to the secondary nav when the plan-orders flag is on, and every admin page uses the same `max-w-7xl` width.
