# test/app

Application boundary tests using mocked Supabase and shared UI dependencies. Cover login and recovery validation, shared-profile field patches, admin overview failures and team access states. These tests verify call ownership and UI behavior; database policies are exercised separately by pgTAP and authenticated workflows by browser tests. Kit URL fixtures use the `*.merqo.io` production hosts.

Profile regressions verify independent simultaneous saves, rejected-save feedback and retry with values retained. Avatar storage cleanup regressions are colocated in src/app/profile/.

`admin-overview-health.test.tsx` renders the overview and products pages with only the registry, push-only and live product lists, grants, support and metrics dependencies mocked, and stubs the products page's tenant-health section. The push-only list is mocked empty, so the overview fixtures carry no push-only kit rows such as PrintKit. The key-numbers assertions follow the shared layout: a total outage shows as a load error, not as totals.

`dashboard-app-page.test.tsx` stubs the dashboard's plan-orders section so the page test needs no plan-order data, and awaits `act` so the Suspense-streamed discovery section has arrived.

`slug-boundary.test.ts` proves malformed kit slugs never reach the vendor context.

`waitlist-action.test.ts` covers the public `/waitlist` Server Action: slug validation against the early-access kits and the email schema.

`waitlist-action.test.ts` also covers the `updatesOptIn` checkbox (ticked, unticked, bad value).

`login-rejections.test.tsx` and `waitlist-action.test.ts` mock the rate limiter and the sign-in action; the limiter itself is tested in `src/lib`.

`login-page.test.tsx` and `login-rejections.test.tsx` assert the friendly auth error copy from `src/lib/auth-error-copy.ts` rather than raw provider messages (including the weak-password message and requirements hint on signup), while `profile-form.test.tsx` checks the "Business name" field and rejected-save retry, and `profile-actions.test.ts` checks the friendly profile save error when the RPC throws.

`admin-overview-health.test.tsx` asserts the admin empty-state copy ("No products yet", "No live products yet"). The vendor list is covered beside its page, in `src/app/admin/vendors/page.test.tsx`.

Tests that mocked the deleted local primitive paths import from `@merqo/ui/primitives` instead.

`savings-summary.test.tsx` asserts the dashboard Pro estimate line ("more with Pro features") shows only when there is upside and never reads as an upgrade prompt.

Both login test files mock `useSearchParams` because the login page reads `?error=link`.

Money shows through `formatMoney` and relative times through `Timestamp`, both from `@merqo/ui`; there are no local copies of either.

The kit-journey, hero and faq/waitlist page tests cover PrintKit and the outcome-first kit labels.

`plan-orders-pages.test.tsx` covers the admin plan-orders page and the dashboard `PlanOrdersSection` (flag off, empty, listed and failed reads, and the interval and Founder badge per order).

The login tests expect the Google-specific and sign-up fallback errors from the shared `LoginForm`; the reset-password dom tests expect its field-level validation and the "Updating…" pending label; `product-tile.test.tsx` checks the unreachable tile keeps its name as an h3 with the status outside the heading.

Tests assert display copy with the brand standard: kit names as QKit, PayKit, PrintKit, LoopKit and StockKit, and the umbrella brand as lowercase "merqo". Slugs such as `qkit` stay lowercase.

`access-team-states.test.tsx` marks the signed-in team member with a "You" badge.

`plan-orders-pages.test.tsx` renders the admin Plan orders page and the dashboard plan section with the order store, subscriptions and founder offer mocked.

`login-page.test.tsx` and `login-rejections.test.tsx` pin an ordinary date, so the sign-in page renders without festive decorations whenever they run.

`health-route.test.ts` covers `GET /api/health` and what `withLogging` records for it.
