# trials

## Purpose

Daily Vercel cron that starts the 30-day Pro trial for QKit vendors who have
placed their first order. Scheduled at 02:00 UTC in `vercel.json`.

## Contents

- `route.ts`: `GET`. Rejects with 401 unless the `Authorization` header equals
  `Bearer ${CRON_SECRET}` (constant-time compare; an unset secret rejects
  everything). Otherwise runs `runTrialSweep()`, then `closeLapsedCancellations()` (flips subscriptions cancelled at period end whose period is over to `canceled`, so SQL readers of `status = 'active'` agree; a failure returns `canceledAtPeriodEnd: null` and does not stop the run), then the reminders, and returns the sweep counts with `canceledAtPeriodEnd` and `reminders`.
  The sweep looks up at most 25 vendors per run, one at a time, to stay under
  QKit's per-IP rate limit.
- `route.test.ts`: auth, error handling and reminder isolation.

## Trial-end reminder

Vendors whose live trial ends between now+1 day and now+3 days, and with no active paid subscription, get one email
(plain text and HTML) saying the trial ends, the account stays on Free with all
data kept, and nothing is charged (the trial takes no card). It links to
PayKit's `/dashboard/plan`. `trials.reminder_sent_at` is claimed
atomically before the send, so overlapping or repeated runs never double-send;
a failed send clears the claim and is retried on the next run while the trial is
still in the window. Needs migration `0055`.

Env vars (server-only): `RESEND_API_KEY` and `RESEND_FROM` (for example
`Merqo <hello@merqo.io>`, a Resend-verified sender). If either is unset the
reminders are skipped and the result shows `skipped: "email_not_configured"`.

## Parent

[cron](../README.md)
