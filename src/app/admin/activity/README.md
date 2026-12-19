# src/app/admin/activity

The team-gated activity page reads the latest 100 audit entries and converts them to serializable shared-UI rows. The client adapter owns the action labels (including the subscription, refund-and-end and event pass actions `grant_subscription`, `cancel_subscription`, `refund_end_subscription`, `mint_event_pass`, `cancel_event_pass`, `repush_entitlements`, `resolve_subscription_request` and `decline_subscription_request`, the trial actions `check_first_order`, `set_trial_uen` and `override_trial`, `check_plan_order` and `cancel_plan_order` (written from `/admin/plan-orders`), and `view_vendor`, written when a vendor detail page is opened, with only an email hash) the CSV download callback and the label for the retired `toggle_bundle_discount` action (historical rows only); service-role access and actor resolution stay on the server.

Page header follows the shared admin pattern (Admin eyebrow, display title equal to the nav label, one-line description) and sets its browser title via `metadata`.

Empty states use the shared `EmptyState size="compact"` from `@merqo/ui`; there is no local dashed box.

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`.

- `activity-log.tsx`: pages the loaded entries 25 at a time, humanizes action names (unknown ones fall back to a sentence-cased form via `humanizeSlug`) and has a "Hide view events" checkbox, ticked by default; `page.tsx` renders `detail` as readable `key: value` pairs (hash-like keys omitted, nested values and arrays flattened) and notes when the 100-entry cap is hit.
