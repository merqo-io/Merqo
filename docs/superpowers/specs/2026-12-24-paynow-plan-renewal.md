# PayNow plan renewal

## Problem

A plan paid by hand (PayNow) stays `status = 'active'` after its period ends.
The order flow only checked the status, so a vendor whose plan was due or had
ended was told they already had an active plan and could not pay. An existing
founder was also priced at the full catalog price, and every grant started at
the time of the grant, so paying early lost paid days.

Research: Apple and Google keep the renewal date when payment recovers in grace
and restart from the payment date after it
([Apple](https://developer.apple.com/help/app-store-connect/manage-subscriptions/enable-billing-grace-period-for-auto-renewable-subscriptions),
[Google](https://developer.android.com/google/play/billing/lifecycle/subscriptions)).

## Behaviour

1. Same plan, one active row, phase from `subscriptionPhase`:
   - active, more than 7 days left: no pay buttons; "Active until D. You can
     renew from D-7." The window opens at Singapore midnight of the shown
     date.
   - active, 7 days or less left: renewal allowed. Grace: allowed, "Renewal
     due. Your plan stays on until <grace end>."
   - expired: allowed, "Your plan ended on D."
   - paused, or a scheduled plan change: not allowed, contact message.
   - cancelled at period end and still running: allowed inside the 7 days; the
     grant clears the flag.
2. A different plan covering the same kit blocks only while its phase is not
   expired, both when the order starts and at the grant.
3. Price: `founderPricingFor` / `loadFounderPricing`, the rule the admin
   renewal uses. "new" and "renewal" both pay the founder price; the "Limited
   spots" line is only for "new".
4. Start of the granted period: the same-plan row's period end if it is active,
   in grace or paused at the grant, else now. The renewal anchor is the same
   instant.
5. Idempotency: the start is fixed once per order before the grant, in the
   nullable column `plan_orders.period_start` (migration `0059`), first write
   wins and it is read back. A retry reuses it, so a period is never extended
   twice. While an earlier order for the plan has a start but no recorded
   grant, a later order waits with a `problem` naming it, so the earlier retry
   cannot overwrite it; fix the cause, then Check payment on the first order.
   Unique indexes allow one confirmed order with a start per vendor and plan,
   and no shared start. The subscription is read again after that check. A
   fixed start moves only while the vendor has no subscription row for the
   plan; otherwise it is kept, with a `problem` once it is a day old.
6. Hosted migrations are applied by hand, so the code runs before `0059`. While
   the column is missing, a renewal is refused when it starts, before money
   moves, the dashboard shows the renewal text without pay buttons, and
   first purchases grant as before.
7. The server decides everything; the button sends only plan slug and interval.
8. `0059` replaces `enforce_founder_cap()`: updating a row that is already the
   vendor's founder row skips the offer and cap checks (the plan check stays),
   so a founder can renew after the offer closes. New claims are still
   enforced, and only they can fall back to a non-founder grant.
9. A renewal moves `founder_until` to the period start plus 12 months.
10. One open order per plan: a new order is blocked while one for the plan is
    paid-claimed or confirmed, at any interval. A pending one is reused, and
    `0059` allows only one pending order per vendor and plan. It refuses to
    run, changing nothing, while duplicates exist.
11. A reused pending order whose amount or founder flag differs from the
    current quote is cancelled and replaced.
12. A paid order refused at the grant (a different live plan covers the kit)
    keeps its `problem`, stays on the admin Plan orders page and is retried
    with Check payment. Refunds are manual.
13. The vendor sees one line per grant reference (the newest order), worded by
    phase, never "renews" with a past date.
14. An upgrade quote during a period that starts in the future is capped at one
    full price difference.
15. A cancelled order's PayNow page stays payable. The cron looks up every
    cancelled order created in the last 37 days that is not yet flagged or
    closed, in pages; the return route looks up only that vendor's newest 5,
    since each lookup runs inside a redirect. A claimed or confirmed one gets a
    `problem` and one founder alert. It is never granted and its status does
    not change.
16. A paid order that is not granted (held behind another order, refused, a
    PayKit mismatch, or a grant that throws) gets a `problem` starting
    "not granted: " and one founder alert, sent only by the run whose
    conditional update first made the order stuck. The reason stays across
    runs and is removed by the grant; a resolved mismatch removes its own. The
    alert carries the order id, plan and reason, no vendor data. An alert that
    does not send, for this or for item 15, adds " (alert not sent)" to the
    `problem`, and the next run that meets the order sends it again.
17. "Close as refunded": the admin refunds by hand, then closes an ungranted
    order that is confirmed, or pending, paid-claimed or expired with a PayKit
    mismatch.
    It first writes a `problem` starting "closing as refunded" (keeping the one
    it replaces, with a token unique to the attempt, so a retry swaps in its own
    and an earlier attempt cannot remove it), then takes the grant claim. It is refused, restoring the old
    `problem`, while a grant holds a live claim or once a subscription or event
    pass carries the order. Otherwise it sets `cancelled` with `problem`
    "closed as refunded", clearing `period_start` so the next renewal can use
    it. The order is never granted, reconciled or flagged again. A close that
    dies part way leaves the marker: the order stays open, is never granted,
    confirmed, cancelled or offered for payment, and the same button finishes
    it (after the stale window if the dead run held the claim). A grant that succeeds anyway leaves no
    marker or "not granted:" text on the granted order.
18. A vendor who has created 10 orders in the last 24 hours cannot create
    another; a payable pending order at the current quote is still reused.
