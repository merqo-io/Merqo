# Design specifications

Dated specifications retain product and integration decisions. Vendor Telegram activity alerts use Merqo's shared bot after the retirement of kit-local bots. A user must initiate contact with each bot before it can send messages; private chat IDs themselves are not scoped to each bot. Current webhook and notification contracts live in their route READMEs and source tests.

`2026-12-24-paynow-plan-renewal.md` covers paying again for a plan by PayNow: when it opens, the price, the period it starts, how a payment is granted once, and what happens to a paid order that is not granted, including closing one as refunded and retrying a founder alert that did not send.

- [`2026-12-24-entitlement-reconcile.md`](2026-12-24-entitlement-reconcile.md): retries, the daily reconcile and the grace week in kit entitlements.
- [`2026-12-25-plan-renewal-reminder.md`](2026-12-25-plan-renewal-reminder.md): the email sent when a hand-renewed plan can be paid for again.
