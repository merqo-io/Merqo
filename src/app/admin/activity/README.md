# src/app/admin/activity

The team-gated audit log, on `@merqo/ui`'s `AdminActivityPage`. `@/lib/admin-activity` reads one page at a time from `merqo.admin_audit`, newest first, with the action, date (Singapore days), vendor and view-event filters applied in SQL. A failed read shows the shared failed state.

- Action names and labels come from `@/lib/admin-manifest`: its capabilities plus `LEGACY_ACTIONS`. A new audit name needs a label there, or the Action filter cannot select it. A retired name listed in `ACTION_ALIASES` is shown and filtered as its capability. Kit access rows have no target (the email may have no account), so they name the vendor from `detail.email`.
- "Hide view events" is on by default. Turning it off puts `views=show` in the URL, which the pager, filters and clear link keep.
- `?vendor=<user id>` shows rows targeting that account, naming its email (or the email hash a vendor page view stores), or targeting one of its subscriptions, event passes, plan orders, plan requests or support messages. Those record ids are read from their tables in pages; past 100 of them the log is read 100 ids at a time, merged here and paged, to keep each PostgREST URL short. Known gap: the billing opening date, revenue cap and bundle discount changes belong to no vendor, so a scoped log never holds them. A value that is not a UUID gives an empty log.
- Rows are never matched by who did them: every audit row here is written by a staff action, so a vendor who is also staff would otherwise collect their work on other vendors. A vendor page view targets the account; older views stored no target and leave that column blank.
- Only listed `detail` fields are shown, each checked for shape. Emails and long numbers in a reason are masked; ISO dates, UUIDs and money amounts are kept. A row that stored a vendor email names that address, and links to the vendor page by account id when the address has an account. If that lookup fails, the rows still show, without those links.

## Contents

- `page.tsx` — the page.
- `page.test.tsx` — access check, URL state and failed state.

## Parent

[admin](../README.md)
