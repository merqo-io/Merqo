# login

## Purpose

Vendor sign-in page — email/password sign-in/sign-up and Google OAuth in a
single client component, matching the login page shape shared across every
merqo kit.

## Contents

- `page.tsx` — server wrapper that reads `signupEnabled()` and renders `LoginClient`.
- `login-client.tsx` — `LoginClient`: `AuthShell`-wrapped form with
  Google OAuth (`signInWithOAuth`, forced `hl=en`), email/password
  sign-in/sign-up via controlled fields and Supabase Auth,
  a "check your email" state for signup confirmation, and forgot-password
  via `resetPasswordForEmail`.

## Connectivity

Uses `AuthShell` (`@merqo/ui`) for the card container; the sign-in/sign-up toggle is its footer.
Successful sign-in/sign-up navigates to `/post-login`, which selects the
account's vendor or team destination.

Google branding uses `GoogleMark` from `@merqo/ui`; merqo branding uses the single `components/brand/Wordmark`.

## Parent

See the repo root [README.md](../../../README.md) for the full `src/app/`
layout.

`layout.tsx` forces per-request rendering so the nonce CSP from `proxy.ts` reaches this page's scripts.

In sign-up mode a weak password shows the specific failed rule (from the server's `reasons`), and the shared `PasswordRequirementsHint` next to the Password label states the requirements.

Password sign-in runs through the signInWithPasswordAction server action so attempts are counted per IP (10 per 15 minutes, fail open).

The page shows plain "Could not ... Try again." errors through the shared `authErrorMessage` from `@merqo/ui` instead of raw Supabase messages, with neutral copy for an existing account. Both go through `mapAuthError` in `src/lib/auth-error-copy.ts`, which logs only the tag and error code for an unmapped error. `page.dom.test.tsx` covers wrong password, rate limit, network and the unmapped fallback.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

The page reads ?error=link after mount and shows the expired-link message; page.dom.test.tsx covers it.

Duplicate signups are detected with the shared `authErrorKind` (`email_exists`, by message or error code), so the page never reveals an existing account.

The form (Google button, email and password fields, sign-in/sign-up toggle, forgot-password link and the check-your-email panel) is the shared `LoginForm`; the page keeps only the `AuthShell`, the Supabase calls and the `authErrorCopy` mapping, so field styling and error markup now come from `@merqo/ui`.

Sign-up is hidden when `VERCEL_ENV=preview` (staging and previews, where Supabase signups are off): `page.tsx` passes `signupEnabled` from `lib/signup-enabled.ts`, and `LoginClient` then omits the sign-up handler, so the "Create an account" toggle is gone and the form stays in sign-in mode. Production and unset (local dev) show it. The URL cannot switch modes.

During a festival run the page shows the shared festive decorations (`FestiveLoginDecoration` behind the card, `FestiveMotif` beside the wordmark and in the card's corner). They take no `now`, so the device clock alone decides and there is nothing to hydrate differently.
