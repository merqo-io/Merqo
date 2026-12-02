# src/app/reset-password

Recovery form for the session established by the auth callback. passwordChangeSchema validates both fields before updateUser; repeated submissions are blocked while pending. Returned failures go through authErrorCopy, so a weak password names the rule that failed, and the shared `PasswordRequirementsHint` beside the field states the password requirements. Returned and thrown failures retain the form and show feedback; successful updates navigate to /post-login. DOM tests verify validation, error recovery and pending-state reset.

The form uses the shared components/brand/Wordmark for merqo branding.

`layout.tsx` forces per-request rendering so the nonce CSP from `proxy.ts` reaches this page's scripts.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

The form is the shared `ResetPasswordForm` inside the page's `AuthShell`; the page keeps only the Supabase `updateUser` call and its error copy from the shared `authErrorMessage`, the redirect to `/post-login` and the `mapAuthError` mapping, which logs only the tag and error code for an unmapped error. `page.dom.test.tsx` covers weak password, rate limit and the unmapped fallback. Length and match checks run in the shared form.

`page.dom.test.tsx` also covers the "Updating…" pending label.
