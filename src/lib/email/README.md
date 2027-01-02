# email

## Purpose

Outbound transactional email through Resend's HTTP API (no SDK). Server-only.

## Contents

- `resend.ts`: `emailConfigured()` (both `RESEND_API_KEY` and `RESEND_FROM` set) and `sendEmail()`, which gives up after 5 seconds and throws on any non-2xx so callers mark work done only after a real send. Also exports `CONTACT_EMAIL` and `escapeHtml` for the email builders.
- `resend.test.ts`: request shape, failure and unconfigured paths.
- `trial-end-reminder.ts`: `buildTrialEndReminder(endsAtIso, upgradeUrl, nowMs)` returns the subject (day count derived from the end date), plain text and HTML for the trial-end email (end date in Asia/Singapore, nothing charged, account stays on Free).
- `trial-end-reminder.test.ts`: date zone, copy and banned-phrase checks.
- `plan-renewal-reminder.ts`: `buildPlanRenewalReminder({ planName, endsAtIso, renewUrl })` returns the subject, text and HTML for the email sent when a plan's renewal window opens (Singapore end date, no automatic renewal, 7-day grace; a dashboard link, or "contact us" when `renewUrl` is null; no price).
- `plan-renewal-reminder.test.ts`: date zone, copy and the no-link variant.
- `plan-order-emails.ts`: `buildPlanStarted` and `buildPaymentNotFound` (`{ planSlug, dashboardUrl }`), the vendor emails for a granted PayNow order and a rejected payment; neither is a receipt. Covered by `../plan-orders/vendor-email.test.ts`.

## Parent

[lib](../README.md)
