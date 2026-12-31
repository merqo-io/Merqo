# profile

Shared account settings for the vendor dashboard and team console. The page and
mutating actions require a signed-in user; profile identity comes from the
verified session, never a submitted user ID. The account menu's
`/dashboard/profile` link redirects to this `/profile` route. Display copy
writes the brand as lowercase "merqo".

## Data ownership

`actions.ts` validates stall-name and social-link input, then invokes the
owner-scoped `patch_vendor_profile` RPC. Each save changes only its own column;
concurrent edits to the other column survive. Missing shared rows are provisioned
atomically. Empty social links clear links; omitted fields remain unchanged.
The page reads the shared profile through `getOrCreateVendorProfile`.

`profile-form.tsx` composes five route-local sections plus the Telegram alerts card, which sits under social links in the second column. Each section owns its pending and validation state, so one save does not block another. The avatar, display-name and password sections use the browser Supabase auth client for display name,
avatar metadata and password. These fields are shared by the Supabase account,
not kit-local records. Shared sections/social fields/image uploader come from
`@merqo/ui`; `lib/image-upload-adapter.ts` owns Storage uploads and best-effort
cleanup. Successful replacement cleans up the previous object; returned save
errors restore the previous visible avatar and attempt unused-upload cleanup.
An uncertain network outcome is not proof that a metadata write did not commit.

## Vendor Telegram

`vendor-telegram-actions.ts` mints a vendor link token, disconnects the
session user's own connection, or sends them a fixed test message
(`sendVendorTelegramTest`, five an hour per user, failing closed, with its own wording for a counter outage) through the
service client. The card shows "Send test" and its result only while connected.
`vendor-telegram-connect.tsx` adapts action results to the shared Telegram
section's failure contract. Connecting opens a pop-up with the QR code, which
works once, for 30 minutes; after that the pop-up offers "Get a new code". The
adapter refreshes after disconnect and whenever the section checks the
connection: on "Check connection" or on return from Telegram. The page reads the
current connection with its own-row session/RLS client and passes it to `ProfileForm`.

The page sets its tab title to "Profile". The page header's way back to `/dashboard` is `@merqo/ui`'s `BackButton`, given `next/link`.

`page.tsx` also shows "Founding merchant #01" under the heading when the vendor holds a kept founder number (read with `loadFounderNumber`; a failed lookup shows nothing, and no price appears). While a free trial is running it also shows "Pro trial: N days left" (read with `loadVendorTrial`); a blocked, ended or missing trial shows nothing.

`loading.tsx` is the route skeleton shown while the session, profile and Telegram lookups resolve; `loading.test.tsx` covers it.

## Verification

Action tests cover validation, verified identity and field-specific patches.
Form tests cover shared UI wiring, auth updates and error behavior. Database
policy and cross-kit shared-session behavior need integration validation.

## Parent

[app](../README.md)

The Telegram actions import the service client directly; an `eslint-disable` description records why (no client write grant).

The vendor Telegram connect QR renders as an `<img>` with a `data:image/svg+xml` URI, and `@merqo/ui` (v0.37.0) allowlists the deep link.

Profile sections show action-specific "Could not ... Try again." errors, and the stall-name field is labelled "Business name" in the UI.

Buttons, inputs, labels, selects, switches and tooltips used here, and cn, are imported from `@merqo/ui/primitives`; there are no local copies.

Server Actions here return the shared `ActionResult` from `@merqo/ui/kit-api`.

Profile form sections import `FORM_LABEL_CLASS` and `FORM_ERROR_CLASS` from `@merqo/ui`.

Since `@merqo/ui` 0.54.1 the Telegram disconnect asks for confirmation in a dialog before calling the action; `vendor-telegram-connect.test.tsx` taps through it by touch.

The page shows "Renewal due in N days" during a subscription's grace week and "Plan paused until <date>" while a pause runs, from `vendorStatusLine`. It names no price.

The page title block (eyebrow, h1 and muted line) is the shared `PageHeader` from `@merqo/ui`, which keeps its own bottom margin: the page's `space-y-8` is overridden by any margin class on the header. `loading.tsx` uses `Skeleton`.
