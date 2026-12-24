# src/app/actions

Server Actions for vendor feedback, support messages and the public kit waitlist. Validate payloads before database work, resolve the signed-in actor from Supabase, and keep vendor writes on the session client so RLS checks ownership. Tests cover rejected payloads, authentication failures and database failures.

Kit slugs passed to the upgrade and downgrade actions are parsed with `kitSlugSchema` before any lookup. Both actions only file a `subscription_requests` row for the merqo team; they never call a kit.

Support and hub-feedback actions send a founder alert after a successful insert; an alert failure never fails the submission.

`waitlist.ts` also reads the unticked `updatesOptIn` checkbox (Zod: `"on"` or absent) and passes it on.

The waitlist (5/hour per IP), password sign-in in `auth.ts` (10 per 15 minutes per IP), support and feedback (10/hour per user) actions are rate limited through `src/lib/rate-limit.ts` and fail open if the counter is down.

`waitlist.ts` failures return "Could not join the waitlist. Try again." and log the raw error with `console.error`; the success message is "You're on the list. We'll email you when it opens."

Server Actions here return the shared `ActionResult` from `@merqo/ui/kit-api`.

`landing-account.ts` adapts the shared account menu's `{ category, message }` support payload to `submitSupportMessageAction`'s `{ category, body }`.

`plan-orders.ts` holds `startPlanOrderAction`, which creates the signed-in vendor's PayNow order for a plan and a `month` or `year` interval (the amount and founder flag are decided server-side) and returns the pay page URL; it refuses unless `PLAN_ORDERS_ENABLED=true`. The return URL is built from the server env `PLAN_ORDERS_RETURN_ORIGIN`, never from request headers.

`downgrade.ts` names the plan in the cancel request: a plan that has not run out wins over a lapsed one still marked active (`downgrade.test.ts`).
