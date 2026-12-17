# email

## Purpose

Outbound transactional email through Resend's HTTP API (no SDK). Server-only.

## Contents

- `resend.ts`: `emailConfigured()` (both `RESEND_API_KEY` and `RESEND_FROM` set) and `sendEmail()`, which throws on any non-2xx so callers mark work done only after a real send.
- `resend.test.ts`: request shape, failure and unconfigured paths.
- `trial-end-reminder.ts`: `buildTrialEndReminder(endsAtIso, upgradeUrl, nowMs)` returns the subject (day count derived from the end date), plain text and HTML for the trial-end email (end date in Asia/Singapore, nothing charged, account stays on Free).
- `trial-end-reminder.test.ts`: date zone, copy and banned-phrase checks.

## Parent

[lib](../README.md)
