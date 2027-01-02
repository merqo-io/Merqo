# Documentation

- DEPLOY.md describes Supabase/Vercel setup (only `main` deploys from git, with previews off) and the Telegram bots (one per environment: staging bot on Preview, prod bot on Production). Users must initiate contact with that bot before it can message them; private chat IDs identify the same user across bots. Its founder-alert section removes the old Vault secrets with a direct `delete from vault.secrets`, since Vault has no delete function.
- TELEGRAM.md is the bot's day-2 runbook: where the token and webhook secret live (the token is stored twice), the health check, token and webhook-secret rotation, bot ownership, and why each environment (Preview=staging bot, Production=prod bot) has its own bot, webhook secret and `setWebhook` call. It also points kits at the `vendor-connect-status` check for whether a vendor is connected.
- STAGING.md is the staging environment runbook (staging deploys from pushes to `staging`; on-demand previews use the `vercel` CLI): the staging Supabase project, the `staging` branch and its subdomain, `Preview` env vars, the env model (shared variables split Production/Preview, per-project staging secrets), seeding, the end-to-end check, the `staging-keepalive` workflow (publishable-key read of `merqo.plans`) that stops the free project pausing, the rollout checklist for the other four kits, and the staging-first gate for migration-bearing PRs.
- SCHEMA-DRIFT.md is the schema drift runbook: run the fingerprint SQL on staging and production and compare it with the CI-built expected fingerprint, or let the workflow's hosted check do it through a read-only role (one-time setup in its "Hosted check" section) and track drift in one issue; line endings, whole-line comments and whitespace in function bodies are ignored. It also covers the accepted-drift list; fingerprint names are full signatures and the compare rejects duplicate names.
- audit-checkpoint-2026-10-09.md records the product review and validation limits.
- security/ holds the personal-data inventory and its proposed drop list (nothing is dropped until the owner approves).
- FILE-LAYOUT.md maps the source tree (app router, landing components, API routes including the public `/api/plans` catalog, libraries, components, migrations).
- DATA-MODEL.md documents the `merqo.*` schema, Telegram identity and vendor-connect tables, and the kit to merqo HTTP direction, plus the Event Pass settle columns (`0043`), and the founder numbers and billing open date (`0045`). Migration `0046` adds `merqo.trials` and `merqo.trial_checks` for the first-order Pro trial and its abuse check. Migration `0047` adds `merqo.subscription_pauses` and `subscriptions.scheduled_plan_slug` for pauses and downgrades at renewal; grace is computed on read. Migration `0048` adds `merqo.payments` and the revenue cap settings on `billing_config`.
- meta/ holds standing operational and product notes.
- CONSTITUTION.md lists the invariants that override other guidance.
- harness.md is the full reference for the Protostar hooks and merge gates.
- adr/ holds architecture decision records.
- superpowers/plans/ and superpowers/specs/ retain dated implementation and design evidence. They describe the decisions at that time; current source, migrations and root documentation establish present behavior.

Founder Telegram alerts are sent by the app using `MERQO_FOUNDER_TELEGRAM_CHAT_ID` (see DEPLOY.md); no database trigger or Vault secret is involved. Kits send theirs through `notify-founder`, including PrintKit's `print_failure` alert when a vendor's labels are failing (see TELEGRAM.md). Do not add tokens or private contact details to documentation.

`DEPLOY.md` now names the live domains, `qkit.merqo.io` and `www.merqo.io`, instead of the old `*.vercel.app` hosts.

DEPLOY.md step 7 covers PrintKit: after migration `0042` adds its `push_only` row, set `app_url` and `provision_secret` so entitlement pushes reach it.

Shared UI primitives (button, input, label, select, switch, tooltip, badge) and `cn` now come from `@merqo/ui/primitives`; Badge comes from there too, so no local primitive remains.

`DATA-MODEL.md` describes the 2027 pricing migration (`0050`): Pro at S$19.90 with a founder price column, a flat S$14 Event Pass, and Starter retired (it lists the pricing data only, with no charging start date); `0051` stores the Event Pass only as `price_cents` and `duration_days`; `0052` records each plan order's interval and founder flag.

For the "I've paid" claim flow, DEPLOY.md lists the setup (`PAYKIT_CALLBACK_SECRET` on both sides and PayKit's callback URL to `/api/paykit/payment-status`), and DATA-MODEL.md covers migration `0061`, which records a granted plan order as income.

DATA-MODEL.md also covers PayNow renewal and the `plan_orders` period start and indexes (`0059`), and how stuck and refunded plan orders are marked, including an unfinished close and an unsent founder alert. It covers the plan renewal reminder column and function (`0060`) too.
