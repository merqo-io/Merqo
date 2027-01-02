# lib

Shared domain logic, validated HTTP boundaries, database adapters and display
helpers. Session clients enforce vendor RLS; service clients are server-only and
require the caller to establish the relevant authorization first.

## Authorization and persistence

`team.ts` and `admin.ts` establish team access and support the operator console. `admin-manifest.ts` declares its sections, capabilities and older audit action names, `admin-runner.ts` runs a capability (team check, then audit) and `admin-activity.ts` reads the filtered audit log, filing a retired action name under its capability printing timestamp details as Singapore days (plain dates as stored) and printing an `outcome` detail only when the outcome column does not. Writes that run beside a capability (a replaced plan closing, a request resolving, what the plan-order service answered) add their own rows with `recordAudit`. A minted event pass and the trial capabilities target the vendor, so `admin-activity.ts` treats their targets as accounts. Kit access rows have no target and are found by `detail.email`. Team rows target a colleague, so they are never linked to a vendor page. `admin.ts` also turns vendor emails into account ids (`vendorIdsByEmail`, one pass over the auth directory) so staff links never carry an address. `admin-vendors.ts` builds one page of the staff vendor list (filters, paging, account links) and `loadFailed` for the page templates.
`vendor.ts` establishes signed-in vendor context and current legal acceptance.
`merqo-vendor-profile.ts` reads/provisions the shared profile and applies
owner-scoped field patches. `schemas.ts` validates profile input, including
HTTP(S)-only social links. `feedback-support-schemas.ts` validates dialog input.
`types.ts` mirrors the migration contracts; server actions return the shared `ActionResult` from `@merqo/ui/kit-api`.

`team.ts` also requires a verified second factor (`aal2`) for every operator page and
action; `requireTeamMember()` is the membership-only check the `/mfa` page uses.
`nonce-prefixes.ts` lists the routes that get a nonce CSP; `proxy.ts` hands them to the shared `createProxy`, which builds the CSP source lists. The root layout takes `themeProps` from `@merqo/ui/next`.

`products.ts`, `support.ts` and `vendor-feedback.ts` read console data. Registry secrets remain server-side. `admin.ts` owns the
best-effort audit writer; an audit failure is not proof
that the primary mutation failed.
`products.ts` exposes `listLiveProducts()` (status `live`, grantable kits) `listPushOnlyProducts()` (`push_only`, i.e. PrintKit, for activity and tenant health) and `listEntitlementTargets()` (`live` plus `push_only`, for entitlement pushes only).

## Pricing

`pricing/` holds the plan catalog loader and the integer-cent price math
(annual price, co-term proration, All-Access upgrade credit, Event Pass
charges). See `pricing/README.md`.

## Cross-kit calls

`kit-action-request.ts` centralizes timeout, parse and Zod validation for peer
HTTP calls. Metrics and vendor metrics have separate response schemas and
clients; `vendor-activity-client.ts` validates with `vendorActivityPayloadSchema`
from `@merqo/ui/contracts` (optional `incidents`/`recent`) and also accepts an optional `firstOrderAt` (ISO or null; a malformed value is dropped) that starts the free trial, and an optional `paynow` (`{ uen, mobile }` or null, PayKit's PayNow ID; absent or malformed stays undefined). `print-jobs-client.ts` (`getPrintJobs`) reads PrintKit's `/api/merqo/print-jobs` for `/admin/print-jobs` (optional status/email/limit filters, never throws, `ok: false` with a reason on any failure). `tenant-health.ts`
`getTenantHealth()` pools those activity reads (6 at a time, 3000 ms timeout)
into per-vendor incident rows for `/admin/products`, never throwing on a dead kit. `subscription-requests.ts` files, reads (also one vendor's open request, for their page) and closes vendor upgrade/cancel requests;
`landing-nav-user.ts` (`getLandingNavUser`) builds the public pages' nav user: a read-only service-client select of `stall_name` for the session user (`merqo.vendor_profile` has RLS with no policies, so the user client cannot read it), never creating a row, falling back to `toNavUser(user)` on a miss or error.

`event-pass-usage-client.ts` reads the cups a vendor sold on QKit inside an Event Pass window (`getEventPassUsage`, never throws, `ok: false` when unavailable) for the admin settle view;
`entitlements/` derives what each vendor may use per kit and pushes it to the kits (see its README);
`vendor-sync.ts` refreshes grants against the live registry with an email-scoped
throttle, then re-sends the vendor's failed entitlements after the response. `vendor-grants.ts` provides client-safe grant-state helpers.

`customer-notify-auth.ts` verifies the shared bearer secret for inbound Telegram
and legal endpoints. It authenticates a participating server, not an end user.
`founder-alert.ts` sends best-effort founder alerts for new feedback and help requests to `MERQO_FOUNDER_TELEGRAM_CHAT_ID` through `telegram.ts`; it never throws. Its alert builders also serve the `notify-founder` route, so kit alerts carry the kit slug. `printFailureAlertText` and `PRINT_FAILURE_REASONS` back that route's `print_failure` kind, which takes no free text. `planOrderClaimedAlertText` is the alert for a plan payment a vendor marked as paid; it names the order, not the vendor.

`email/` sends transactional email through Resend (`RESEND_API_KEY`, `RESEND_FROM`); today only the trial-end reminder uses it.

`vendor-telegram.ts` looks up a vendor's linked chat and sends to it, for the `notify-vendor` route and the profile page's test message.

`telegram.ts` generates link tokens and sends notifications best-effort (returning whether Telegram accepted the message; an optional third `button` argument attaches one inline
URL button) without
logging credentials. Customer consent and token consumption are database/RPC
contracts; mocked network tests do not establish those database guarantees.

## Pure logic and presentation

`vendor-overview.ts` turns the kits' `overview` answers into the vendor dashboard: totals (QKit plus PayKit sales less PayKit refunds, never below zero), the headline state, To do and Coming up rows with their deep links, and Singapore day labels. An active sales kit with no usable overview counts as not answering; with QKit missing and PayKit refunds today, no amount is shown, since those refunds may belong to the missing QKit sales. `vendor-metrics-schema.ts` accepts the optional `overview` and drops a malformed one without losing the kit's metrics.

`health.ts`, `overview.ts`, `funnel.ts`, `nps.ts` and `savings.ts` derive
console and dashboard figures (`countHealth` counts each kit once, so a lagging kit is not also "reporting"). Funnel counts are distinct populations, so do not
report them as nested conversion stages. `kits.ts` is the family configuration (each kit's readiness, `pilot-completed` or `early-access`, its plain-language `outcome` label used in the landing kit nav, and URL
defaults to `https://<kit>.merqo.io`, overridable with `NEXT_PUBLIC_<KIT>_URL`); each kit's tagline, description and features state only what that kit ships (a set-up step it needs is said, as with StockKit's QKit link);
`humanize.ts` exports `humanizeSlug` ("paid_claimed" -> "Paid claimed"), shared by the admin activity, plan-orders and print-jobs pages. `format.ts` provides `computeTrend`; money and relative times come from `@merqo/ui` (`formatMoney`, `Timestamp`). The form label and error class strings come from `@merqo/ui` (`FORM_LABEL_CLASS`, `FORM_ERROR_CLASS`).
Singapore date keys come from `sgDayKey` in `@merqo/ui` (invalid input gives an empty string, it does not throw); `sg-day-key.test.ts` pins the 16:00Z to 24:00Z window, where the Singapore date is a day ahead of UTC.
`brand-mark.ts` binds merqo's colours to the shared `brandIcon` for the icon routes; `account.ts` safely reads metadata.

`tour-prefs.ts` persists onboarding timestamps best-effort. Both server-render
and client-action call sites exist; failed writes/navigation can still prevent
persistence, and tour status is never authorization.

`with-logging.ts` wraps a route handler and logs method, path, status, duration
and request id to the console, never query strings, headers or bodies.

## Shared UI and Storage

Redirect validation and image resizing come from `@merqo/ui`; local
`safe-redirect.ts` and `image-resize.ts` copies have been removed.
`image-upload-adapter.ts` stays local because it owns bucket/object paths.
Cleanup accepts only supported public avatar buckets and never external OAuth
pictures; owner-folder Storage policies constrain deletion. An uncertain save
outcome is not proof that an uploaded object is unused.

See [supabase](supabase/README.md) for browser/session/service clients.
Co-located tests cover boundary errors and pure behavior; live RLS and cross-kit
integration are verified separately.

`waitlist.ts` writes `marketing_consents` only when the updates box is ticked (re-ticking refreshes it and clears `withdrawn_at`); the wording lives in `waitlist-consent.ts`.

## Parent

[src](../README.md)

The shared CSP builder also allows the Vercel toolbar origin (`vercel.live`) outside production, and images allow `https://*.googleusercontent.com` for Google sign-in avatars.

ate-limit.ts holds clientIp (x-vercel-forwarded-for, x-real-ip, then the last x-forwarded-for hop) and
ateLimit, a Postgres fixed-window counter that fails open or closed per caller. An unresolvable IP is metered in one shared bucket at 10x the limit. earer-guard.ts fronts the kit-to-merqo routes and elegram-limits.ts holds Telegram's 4096-character message cap.

`rate-limit.ts` is a thin wrapper that feeds the shared `@merqo/ui/kit-api` limiter a Postgres-backed store: the fixed-window limiter (`rate_limit_hit`, migration `0041`). `rateLimitVerdict` tells a real limit apart from a store outage for callers that fail closed. `clientIp` resolves the caller from `x-vercel-forwarded-for`, then `x-real-ip`, then the last non-empty `x-forwarded-for` hop (never the spoofable first), only a value that parses as an IP address (`net.isIP`) is accepted; anything else, or nothing, becomes `unknown` and shares one bucket at 10x the route's limit. `bearer-guard.ts` fronts the `/api/merqo` routes with a 300/min per-IP cap (`legal-status` is exempt) and logs rejected bearers without the secret. `telegram-limits.ts` holds Telegram's 4096-character message cap. Counter failures fail open.

`merqo-button.ts` holds `merqoButtonSchema`, the Zod schema for `notify-vendor`'s optional inline button: https on `merqo.io` or a subdomain, no userinfo, returned in parsed form.

`kit-route-limits.ts` holds `KIT_ROUTE_MAX`, the length caps the kit bearer routes apply to free-form strings (`kit_slug` 64, `notify_ref` 128, `phone` 32, `doc_version` 64, `user_agent` 512, `button.text` 40, `button.url` 2048), since the backing columns are unbounded text.

`auth-error-copy.ts` holds `authErrorCopy(raw, fallback, code?, reasons?)`, a wrapper over the shared `authErrorMessage` that keeps neutral copy for duplicate signups, logs only a tag and error code for unmapped errors and returns the fallback. It also exports `mapAuthError(error, context, fallback)`, which the login and reset-password pages use: it applies the shared `authErrorMessage` with the neutral duplicate-signup copy and, for an unmapped error, logs only the tag and `error.code` and returns the fallback. It exports `NEUTRAL_EMAIL_EXISTS` and re-exports `weakPasswordMessage` and `errorReasons` from `@merqo/ui`. The password requirements tooltip text comes from `PasswordRequirementsHint` in `@merqo/ui`.
`pricing/format.ts` maps the stored `qkit` tier to the label Pro; the stored value is unchanged, only its label. The dashboard kit card uses the shared `tierLabel` from `@merqo/ui`.

`components.json` still lists the shadcn `utils` alias `@/lib/utils`, which no longer exists: primitives come from `@merqo/ui/primitives` (see `src/components/ui/README.md`), so local shadcn generation is not used and the alias is stale.

kits.ts also exports KIT_AUTH_ORIGINS, the exact kit origins (from the NEXT_PUBLIC_<KIT>_URL overrides, PrintKit included) that /auth/confirm may forward emailed auth links to.

`paykit/` is the server-only client for PayKit's kit API; `plan-orders/` holds the PayNow plan order store and reconcile logic (see their READMEs).

Plan kinds no longer include `starter` (retired in `0050`): `subscription-requests.ts`, `pricing/` and `entitlements/` accept only `free`, `kit`, `bundle` and `event_pass` plans.

`kits.ts` `PRICING_LINE` is "Try Pro free for 30 days. Free stays free."

`signup-enabled.ts` exports `signupEnabled()`, false only when `VERCEL_ENV=preview`; the login page uses it to hide sign-up where Supabase signups are off.
