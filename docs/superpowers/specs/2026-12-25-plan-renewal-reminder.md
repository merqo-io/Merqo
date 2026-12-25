# Plan renewal reminder

## Problem

PayNow plans do not renew by themselves. Vendors are emailed before a trial
ends but not before a paid plan runs out, so they lose access unless they
happen to open the dashboard.

## Behaviour

1. One email per paid period, on the first daily trials cron run after the
   renewal window opens (Singapore midnight, 7 days before the period end; the
   same `renewalState` that accepts an order).
2. Sent for active `admin_manual` kit and bundle subscriptions. Skipped when the
   plan is cancelled, set to cancel at period end, paused, has a scheduled plan
   change, renews automatically (`stripe`), has a `paid_claimed` or `confirmed`
   order, has a pending `cancel` request for the plan in
   `subscription_requests`, has no email address, has already ended, or another
   active plan holds all of its kits for longer.
3. Content: the plan, the Singapore end date, that it does not renew
   automatically, the 7-day grace (the plan stays on, then its paid features
   turn off), and how to renew. No price.
4. When the vendor can order the plan, the email links to the dashboard and says
   the new period starts when the current one ends. When they cannot (plan
   orders off, no site origin, renewals not grantable, plan not sold or
   unpriced, or a different plan covers one of its kits) it asks them to
   contact team@merqo.io.

## Data

Migration `0060` adds `subscriptions.renewal_reminded_period_end`, the period end
last reminded. Renewing moves `current_period_end`, so the next period is due
again with no reset. It also adds `merqo.plan_renewals_due(from, to)`, service
role only. The end is claimed with a conditional update before sending and
released if the send fails.

A period end that moves after a reminder (for example an admin adds a pause)
sends a new email with the new date once that date's window opens. This is
intended: the date in the earlier email is no longer right.

The code can run before `0060` is applied: the missing function is a skip with
one warning per run.

## Limits

- A plan that leaves the window while sends keep failing gets no reminder.
- A run killed between the claim and the send leaves that period unreminded.
- The dashboard link has no anchor to the "Pay for a plan" section.
