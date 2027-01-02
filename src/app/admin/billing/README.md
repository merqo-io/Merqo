# admin/billing

## Purpose

Team-only page for billing settings and the founder offer. Gated by the admin
layout's `requireMerqoTeam()`. Display copy names kits in PascalCase (QKit, PayKit,
PrintKit) and the brand as lowercase "merqo". Later billing settings belong here.

## Contents

- The page uses the shared `ADMIN_MAIN` width.
- `page.tsx`: `BillingPage` (`revalidate = 0`). Shows the offer state (open, or
  closed by date or by 20 founders), spots left, the close date (billing open
  date plus 60 days) and the founder price read from the plan catalog (S$149/yr or S$14.90/mo; admin only).
- `page.tsx` also links to `/admin/plan-orders` while `PLAN_ORDERS_ENABLED=true`.
- `page.tsx` reads the Founders offer (spots left, close date, state) from `loadFounderOffer`, the same helper the `/api/plans` catalog uses.
- `billing-form.tsx`: `BillingOpenForm`, a date input to set or clear the billing
  open date.
- `actions.ts`: `setBillingOpensAtAction`, Zod-validated, reads the date as a
  Singapore calendar day and writes `merqo.billing_config` through the service
  client on `runAdminAction` (`merqo.billing.set-opens-at`, medium). Setting and
  clearing are both confirmed.
- Revenue: the page also shows the total received since the window start (1
  January of the Singapore year when unset), the typed cap, percent used,
  remaining and a status (No cap set, Under cap, Near cap from 80%, Over cap from
  100%), plus the latest payments. The cap is only ever a value the owner enters.
- `revenue-form.tsx`: `RevenueCapForm`, sets or clears the cap (S$) and window.
  Both need a reason. Clear cap also saves the window start as the form holds
  it, and its dialog says so.
- `payment-form.tsx`: `PaymentForm`, records a payment by vendor email (the
  vendor page passes `fixedEmail`). Granted PayNow plan orders are recorded
  automatically (migration `0061`), so they are not entered by hand; after a
  refund of one, delete its payment.
- `payment-list.tsx`, `delete-payment-button.tsx`: the ledger rows and a
  delete that needs a reason and the vendor's email (the amount when there is no
  email) typed.
- Payment writes revalidate the vendor page by account id.
- `payment-actions.ts`: `setRevenueCapAction`, `recordPaymentAction`,
  `deletePaymentAction`. Zod-validated, amounts converted to integer cents,
  `requireMerqoTeam`. Recording and deleting run through `runAdminAction`
  (`merqo.payment.record`, medium with a strict audit; `merqo.payment.delete`,
  severe), which logs a started row before the write and a completed or failed
  one after it. The reference and note never reach the log. The cap
  (`merqo.billing.set-revenue-cap`, high, so it also needs a reason and logs
  both rows) is audited without its amount.
- `page.test.tsx`, `billing-form.dom.test.tsx`, `revenue-form.dom.test.tsx`, `actions.test.ts`,
  `payment-actions.test.ts`, `payment-forms.dom.test.tsx`: cover them.

## Parent

[admin](../README.md)

Money shows through `formatMoney` and relative times through `Timestamp`, both from `@merqo/ui`; there are no local copies of either.

The billing page shows dates with `sgDayKey` and the cap field value with `centsToDollarString`, both from `@merqo/ui`.

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`.

The Record payment and Delete payment buttons are the shared `AdminActionDialog`. Record payment stays off until the vendor email, amount and date are valid, restates them before saving, and keeps the typed values if saving fails. After a success the form empties once the dialog has closed (`useAfterClose`), and deleting tells staff that the reason is saved in the activity log.

The payment method field is the shared `Select`, and the delete button is a red outline button.

- `payment-list.tsx` pages the ledger rows through `PagedList`; `page.tsx` loads the latest 100 payments and says so when that cap is hit. The plan-orders link is in the admin nav.
