# src/app/admin/activity

The team-gated audit log, on `@merqo/ui`'s `AdminActivityPage`. `@/lib/admin-activity` reads one page at a time from `merqo.admin_audit`, newest first, with the action, date (Singapore days), vendor and view-event filters applied in SQL. A failed read shows the shared failed state.

- Action names and labels come from `@/lib/admin-manifest`: its capabilities plus `LEGACY_ACTIONS`. A new audit name needs a label there, or the Action filter cannot select it. A retired name listed in `ACTION_ALIASES` is shown and filtered as its capability.
- "Hide view events" is on by default. Turning it off puts `views=show` in the URL, which the pager, filters and clear link keep.
- `?vendor=<user id>` shows rows by that account, targeting it, or naming its email (or the email hash a vendor page view stores). Rows that only hold a subscription, pass, order or request id cannot be matched, nor can billing settings or support messages. A value that is not a UUID gives an empty log.
- Only listed `detail` fields are shown, each checked for shape. Emails and long numbers in a reason are masked; ISO dates, UUIDs and money amounts are kept. A row that stored a vendor email names that address and links to the vendor page, which is gone once their last kit is revoked.

## Contents

- `page.tsx` — the page.
- `page.test.tsx` — access check, URL state and failed state.

## Parent

[admin](../README.md)
