# test/lib

## Purpose

Unit tests for `src/lib/*` modules that don't need DOM rendering (schemas,
formatters, gating logic, API-payload validation) — mirrors `src/lib`'s file
names one-to-one. Audit-log fixtures use live actions only. Kit URL fixtures use the `*.merqo.io` production hosts.

## Contents

- `account.test.ts` — `src/lib/account.ts` metadata field reads.
- `admin-activity.test.ts` — the audit log read: team rows never linking to a vendor, paging, filters, view events and their target, vendor scope (never by actor), failed read, the detail allowlist, detail dates as Singapore days, rows that only name a vendor record (including the split into several requests) links by account id, and old and new action names filed together (trial rows name their vendor under both).
  It also covers the payment and subscription capabilities: retired names filed under them, the vendor link on payment and subscription rows, the vendor filter and an outcome shown once.
- `admin.test.ts` — `src/lib/admin.ts`'s read helpers (team/grant listing) and write paths (`grantKit`/`revokeKit`/`removeTeamMember`/`addTeamMemberByEmail` — the last now returns the added member's user id, or `null` when no account matches — plus `recordAudit`'s best-effort insert), incl. duplicate-grant and not-found edge cases, all against a mocked Supabase service client. `vendorIdsByEmail` resolves past 1,000 accounts and throws on a failed read. `hasVendorRecord` covers each record table and a failed read.
- `feedback-action.test.ts` — the vendor feedback Server Action.
- `feedback-support-schemas.test.ts` — the feedback/support Zod schemas.
- `format.test.ts` — `computeTrend` in `src/lib/format.ts`, plus the `@merqo/ui` money and relative-time output merqo relies on.
- `funnel.test.ts` — the onboarding funnel counts in `src/lib/funnel.ts`.
- `health.test.ts` — the `reporting`/`lagging`/`down` classifier in `src/lib/health.ts`.
- `kit-action-request.test.ts` — `src/lib/kit-action-request.ts`'s shared `fetchKitJson` helper (network/HTTP/parse/schema failure modes).
- `kits.test.ts` — the kit family config in `src/lib/kits.ts` (slugs, pilot-completed/early-access status, waitlistable slugs, hrefs).
- `merqo-vendor-profile.test.ts` — the vendor-profile RPC wrapper.
- `metrics-client.test.ts` — the platform metrics fetch + schema validation.
- `nps.test.ts` — NPS bucketing/scoring in `src/lib/nps.ts`.
- `overview.test.ts` — the admin overview's metrics aggregation.
- `overview-fixtures.ts` — QKit and PayKit `overview` payloads and a metrics
  result builder, shared by the vendor overview tests.
- `resolve-support-message-action.test.ts` — the admin's resolve-support-message Server Action.
- `schemas.test.ts` — the shared vendor-profile social/website link schemas.
- `support-action.test.ts` — the vendor support-message submission Server Action.
- `support.test.ts` — the open-support-messages read in `src/lib/support.ts`.
- `vendor-grants.test.ts` — the client-safe `GrantStatus` helpers in `src/lib/vendor-grants.ts`.
- `event-pass-usage-client.test.ts` — the QKit event-pass usage fetch (bearer, window params, vendor mismatch, degrade to unavailable).
- `vendor-metrics-client.test.ts` — the per-vendor stats fetch + schema validation.
- `vendor-sync.test.ts` — vendor kit-grant provisioning/sync.
- `vendor.test.ts` — the vendor dashboard session/grant gate in `src/lib/vendor.ts`, plus `kitCardAction` (activate, waitlist or login CTA).
- `with-logging.test.ts` — `src/lib/with-logging.ts`: what a wrapped route logs,
  and that a thrown error is logged as 500 and rethrown.

## Parent

See the repo root [README.md](../../README.md) for the full test layout.

## Boundary and coverage

Boundary suites cover admin pagination, team authentication, session/server client creation, callback redirects, plan-action requests and waitlist validation. Assert actor and query parameters as well as results; avoid silently accepting a partial administrator listing or treating a failed read as an empty dataset.

`team-boundary.test.ts` also covers the `aal2` gate and the membership-only `requireTeamMember()`.

`format.test.ts` expects `formatRelativeTime` to return `-` for an unparseable timestamp.

`admin-pagination.test.ts` also asserts `listProducts()` excludes `push_only` products from the grant list; `products.test.ts` covers `listLiveProducts()` and `listEntitlementTargets()`.

`kits.test.ts` asserts five kits, including PrintKit; kit fixtures carry the `outcome` field.

The plan-action boundary suite no longer uses `starter` as an upgrade target, since that plan is retired.

`kits.test.ts` asserts `PRICING_LINE` is the 30-day Pro trial line.

`vendor.test.ts` expects kit tile names in display casing (for example QKit), while slugs stay lowercase.

`vendor-grants.test.ts` fixtures use the short kit names set by migration 0058.
