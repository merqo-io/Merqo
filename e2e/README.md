# e2e

## Purpose

Playwright public smoke tests — the app boots and the landing/login pages
render without any Supabase provisioning. Runnable with only `pnpm dev` +
`playwright install`.

## Contents

- `smoke.spec.ts` — login page renders (add-team placeholder uses `merqo.io`); landing renders with a "Sign in"
  action and the hero kit switcher and journey; a signed-out visitor hitting
  `/dashboard` is bounced to `/login`. Also gates an `authed areas` block
  behind `MERQO_E2E_AUTH=1` (CI's `e2e-admin` job only): admin
  overview/vendors/products/team/activity pages render, granting (confirm) then revoking (reason and confirm) a
  vendor's kit access round-trips through the real admin-audit trail
  (checked on `/admin/activity`, where the row names the vendor; a vendor who never signed up has no page to link to), granting a subscription (confirm) then cancelling it at period end (the button, a reason and its confirm) round-trips through the audit trail,
  and adding and removing a team member (each with a reason and a confirm; the Remove button is found by its own name, which includes the member) works. Confirm dialogs go through `confirmDialog`, which waits for the dialog to close (the page behind it is aria-hidden, so the trigger vanishing proves nothing).
- `plan-orders-db.spec.ts`: runs `test/db/plan-orders-rest.test.ts` against the
  local Supabase; skipped without `MERQO_E2E_AUTH=1` (the file it runs also
  refuses a Supabase URL that is not on this machine).
- `plan-renewal-reminder-db.spec.ts`: runs
  `test/db/plan-renewal-reminder-rest.test.ts` the same way.
- `csp.spec.ts` — a dynamic page serves a nonce CSP with nonced scripts and no violations; a static page keeps the static CSP.
- The kit grant and revoke test reads the vendor list as a table: a revoked vendor has no row left.
- `signed-in-smoke.spec.ts` — `renderSmoke` over every dashboard and admin page as the MFA-cleared team member (the vendor page by id, reached through an email link's redirect); a password-only session is sent to `/mfa`.
- `global-setup.ts` + `totp.ts` — sign in once, enrol an authenticator through `/mfa`, save the `aal2` session for authed tests.

## Parent

[merqo](../README.md)
