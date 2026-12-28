# app

## Purpose

Next.js App Router tree — public brand landing, the role-gated operator
console, auth, and shared account pages.

## Contents

- `actions/` — server actions shared across routes.
- `admin/` — merqo-team console: overview + vendors/, team/, products/, feedback/ (all auth-gated).
- `api/` — route-handler API endpoints: merqo's shared Telegram bot's
  webhook, and the bearer-secret endpoints QKit/LoopKit call INTO merqo
  for the customer Telegram-connect flow — the first kit → merqo HTTP
  direction in this codebase; see its own README.
- `about/` — `AboutPage`, the public "Why merqo" page: the QKit origin
  story (a messy coffee-cart queue at a wedding) and how the rest of the
  kit family grew out of it, plus the founder/business-name line matching
  the legal docs' phrasing. Wraps in the same `Nav`/`Footer` as the
  landing page; linked from both.
- `faq/` - public `/faq` page: shared `FaqPage` from `@merqo/ui` inside the same `Nav`/`Footer`; see its README.
- `which-plan/` - public `/which-plan` page: a plan suggestion per vendor type, no prices; see its README.
- Every public page (landing, about, faq, waitlist) passes `await getLandingNavUser(user)` (`src/lib/landing-nav-user.ts`) to `Nav`, so a signed-in visitor gets the account menu, labelled with the stall name the dashboard shows, with Sign out beside the Dashboard link.
- `waitlist/` — public `/waitlist?kit=<slug>` page: the waitlist form with the early-access kit preselected; see its README.
- `apple-icon.tsx` — `AppleIcon` route handler; renders a 180×180 PNG for iOS home-screen touch icons.
- `auth/` — Supabase auth callback route (OAuth code exchange) and `confirm/` (own-domain email links: forwards kit links, verifies merqo links).
- `dashboard/` — vendor dashboard: `(app)/` (the dashboard itself — overview + kit discovery, open to every signed-in user) and `profile/` (a redirect shim to `/profile` — `@merqo/ui`'s `AccountMenu` hardcodes its Profile link to `/dashboard/profile`, the convention every other kit follows, but merqo's real shared account page lives at the top-level `/profile`).
- `error.tsx` / `global-error.tsx` — root React error boundaries, thin wrappers over `ErrorPage` and `GlobalError` from `@merqo/ui`. `error.tsx` shows a "Reference: <digest>" line when Next supplies a digest; `global-error.tsx` no longer shows the wordmark (the shared `GlobalError` has no wordmark slot; `error.tsx` and `not-found.tsx` keep it) and keeps the app's literal token values because the stylesheet has not loaded when the root layout throws.
- `mfa/` — TOTP enrol/verify page that `requireMerqoTeam()` sends password-only team sessions to; see its README.
- `login/` and `reset-password/` carry a `force-dynamic` layout so the nonce CSP from `proxy.ts` reaches their scripts.
- `robots.ts` — disallows all crawling except on the production deployment.
- `globals.css` — Tailwind v4 entry point: theme tokens, an `@layer base` reset (including the `* { border-color: var(--border) }` default — this MUST stay inside `@layer base`, since Tailwind v4's `@import "tailwindcss"` puts every generated utility class in `@layer utilities`, and an unlayered rule always wins the cascade over a layered one regardless of selector specificity; an unlayered version of this exact reset previously defeated every `border-<color>` utility in the app), custom utility classes, and `@source "../../node_modules/@merqo/ui/dist"` (tells Tailwind to scan the built `@merqo/ui` package for utility classes, since it lives outside `src/` and wouldn't otherwise be picked up by Tailwind's default content scan). Color tokens are named "Harbour Control" in the file's own header comment (harbour-navy primary, buoy-amber accent), replacing "Control Room" (pine-green + marigold-gold) — the founder-approved cross-kit brand pick as of 2026-08-19. Dark-mode tokens live under a `.dark` class selector (`@custom-variant dark (&:is(.dark *));`), not a `prefers-color-scheme` media query, so `next-themes`' manual toggle can override the OS preference. Also defines `.tour-example`/`.tour-example-row`/`.tour-example-label`, the shared styling for the small HTML preview embedded in a dashboard-tour step's description (see `src/components/README.md`'s `tour-steps.ts` entry) — same class names and token-driven styling every other kit's `globals.css` carries for the same purpose; the pill itself is now the real `Badge` component rendered to a string, not a hand-styled `.tour-example-pill` class. `--card`/`--popover` were fixed to differ from `--background` in both modes after the Harbour Control rebrand had accidentally collapsed them to the same value; the light-mode delta and, later, the dark-mode delta were each widened further after reading as too subtle. `--success` is a green for positive text (the shared `DeltaPill`), set to 4.5:1 on a 12% tint of itself over the card in both modes. `--gold-text` is the readable gold for text on cards and gold tints (AA in both modes); `--gold-foreground` is only for text on solid `bg-gold`.
- `icon.tsx` — `Icon` route handler; renders the 32×32 PNG favicon.
- `layout.tsx` — `RootLayout`; fonts, metadata (title template `%s | Merqo`), `Providers`, wrapped in `next-themes`' `ThemeProvider` (`attribute="class"`) so `@merqo/ui`'s `AccountMenu` Light/Dark/System control can drive `globals.css`'s `.dark` class.
- `legal/` — public legal document pages (`terms/`, `privacy/`, `end-customer-notice/`), each a one-line Server Component page rendering `@merqo/ui`'s `LegalDocument` with the matching `doc` prop (`"terms"`, `"privacy"`, `"end-customer-notice"`). Linked from the landing footer (`LegalFooterLinks`) and reachable directly; `end-customer-notice/` is linked instead from merqo's own Telegram bot. `accept/` is the interstitial `requireVendorSession` (`src/lib/vendor.ts`) redirects a signed-in vendor to when their terms/privacy acceptance is stale — `page.tsx` reads the `next` search param and renders the client `accept-form.tsx` (`@merqo/ui`'s `TermsAcceptanceCheckbox`, just the agree checkbox, submit disabled until it's checked); `actions.ts`'s `acceptLegalTerms` server action reads the vendor's real `ip`/`user_agent`, inserts both `legal_acceptances` rows (service-role client — `authenticated` only has select on that table) and redirects to `next`, tolerating a `23505` duplicate insert on either row as success independently. Deliberately does not call `requireVendorSession` itself or any other legal-gate check — that would be the gate redirecting to the page it exists to satisfy, an infinite loop. See `legal/README.md` for the full breakdown.
- `login/` — email/password sign-in.
- `no-access/` — explains missing merqo-team access and offers sign-in or an admin-access retry.
- `not-found.tsx` — branded 404, a thin wrapper over `NotFound` from `@merqo/ui` with the shared `components/brand/Wordmark`.
- `page.tsx` — `Home` async server component, the public brand landing page. Composes `Nav`, `Hero`, `KitJourney`, `Faq`, `Closing`, `Footer`, and `BackToTop` from `@/components/landing/`. The `Closing` call carries the pricing line and sign-in CTA. Its own sticky mobile CTA, like every landing CTA, links a signed-in vendor to `/post-login` (never straight to `/admin`) so a non-team vendor doesn't get bounced to `/no-access`.
- `post-login/` — post-authentication redirect router (dashboard vs admin vs no-access).
- `profile/` — shared account page (signed-in gate only — reachable from both the vendor dashboard and the admin console).
- `reset-password/` — password-reset flow.

## Connectivity

`login/` is the sign-in entry point; `post-login/` routes a freshly
authenticated user onward. `dashboard/` is the vendor-facing area,
`admin/` the merqo-team console; `profile/` is shared by both. `api/` is
an internal/ops surface, reached by Telegram's own servers and by sibling
kits, never by a browser inside this app. `layout.tsx` is the ancestor of
every route below; `page.tsx` (the landing page) is the only route
directly under `app/` besides the special Next.js files.

## Shared package note

`page.tsx` now imports `BackToTop` from `@merqo/ui` (v0.31.0) rather than a merqo-local copy.

`error.tsx`, `global-error.tsx` and `not-found.tsx` use plain, calm copy with no contractions; the error boundary is the one place a generic "Something went wrong on our side" line is used.

## Parent

[src](../README.md)

## Touch targets

`globals.css` holds the `@media (pointer: coarse)` rule that gives buttons and inputs a 44px minimum height (icon buttons 44px wide). Desktop sizing is unchanged.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

`icon.tsx` and `apple-icon.tsx` draw `lib/brand-mark.ts`, and the root layout takes `themeProps` from `@merqo/ui/next`.

Money shows through `formatMoney` and relative times through `Timestamp`, both from `@merqo/ui`; there are no local copies of either.

Badges anywhere under this tree come from `Badge` in `@merqo/ui/primitives` (variants `gold`, `soft-destructive`, `success`, `warning`); `--warning` lives in `globals.css`.

`page.tsx` passes `reserveBackToTop` to `Footer` because it renders `BackToTop`; no other page or layout renders `BackToTop`, so none of them pass it (`@merqo/ui` 0.74.0 reserves the space only when asked).

Small labels use `text-xs`, the 12px floor, not an arbitrary size below it.

`loading-a11y.test.tsx` holds each route skeleton to a busy, announced loading state; the staff vendor list and vendor page use the shared `@merqo/ui` admin skeletons.
