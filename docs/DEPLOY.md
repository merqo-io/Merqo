# merqo — Deploy & Attach Runbook

**PayKit payment callbacks for plan orders: apply migration 0061 first, then set the callback secret.** PayKit calls `POST /api/paykit/payment-status` when a vendor marks a payment, undoes it, or it is declined or confirmed. A grant made by that call stores `granted_by = 'callback'`, which only `0061` allows, and `0061` also records each granted order in `merqo.payments`. In this order:

1. Apply `0061_plan_order_income.sql`.
2. Set `PAYKIT_CALLBACK_SECRET` in merqo's Vercel env and redeploy. Every callback is rejected while it is unset.
3. In PayKit's database, on the `kit_api_keys` row with `kit_slug = 'merqo'`, set `callback_url` to the hub's https URL followed by `/api/paykit/payment-status`, and `callback_secret` to the same value.

Without the callback, claims and payments are still picked up when the vendor returns and by the daily cron.

**Apply migration 0052 before deploying the plan-orders interval and founder code**: the code selects `plan_orders.interval` and `plan_orders.founder` everywhere, so deploying first breaks every plan order read.

The initial attach steps and default domains below record the original bootstrap. For an existing installation, do not repeat the registry INSERT or merge step. Apply every pending numbered migration before deploying dependent application code, and verify current domains and environment scopes in the deployment dashboard. The kit-local Phase A bots were retired in favor of merqo's shared bot; existing installations reuse that bot rather than registering another one.

One shared Supabase project (renamed **merqo**), schema per kit. merqo tables in
`merqo.*`, QKit in `public.*`. merqo pulls QKit metrics over HTTP (bearer secret),
never a direct cross-schema query.

Do the steps in order: **A (Supabase) → B (QKit attach) → C (merqo on Vercel)**.
The metrics secret is shared: the SAME value goes in QKit's Vercel env
(`MERQO_METRICS_SECRET`) and merqo's `merqo.products.metrics_secret`. Keep it out
of git — it lives only in Vercel env + the DB row.

## A. Supabase (shared project)

1. **Rename** the project to `merqo` (Settings → General). Cosmetic — ref/URL/keys unchanged.
2. **Keys** (Settings → API): note Project URL, publishable (anon) key, secret (service_role) key.
3. **Expose the merqo schema**: Settings → API → _Exposed schemas_ → add `merqo` → Save.
   (Without this, supabase-js returns PGRST106 for `merqo.*`.)
4. **Auth**: enable _Confirm email_ (Auth → Providers/Settings). Security gate — without
   it, someone can sign up as another vendor's email and inherit their `vendor_links`.
5. **Apply the merqo migration** (from the merqo repo):
   ```bash
   pnpm dlx supabase login          # interactive
   pnpm dlx supabase link --project-ref <PROJECT_REF>
   pnpm dlx supabase db push        # creates merqo schema + tables + grants
   ```
6. **Seed the QKit registry row** (SQL editor) — replace the secret placeholder:
   ```sql
   insert into merqo.products (slug, name, status, app_url, metrics_url, metrics_secret)
   values ('qkit', 'Merqo qkit — Queue', 'live',
           'https://qkit.merqo.io',
           'https://qkit.merqo.io/api/merqo/metrics',
           '<MERQO_METRICS_SECRET>');
   ```
7. **Point PrintKit at its entitlement push** (after `0042` is applied). PrintKit is a
   push-only row: replace the placeholder and use the PrintKit URL for the database
   (staging `https://printkit-staging.merqo.io`, production `https://printkit.merqo.io`):
   ```sql
   update merqo.products
   set app_url = 'https://printkit.merqo.io',
       provision_secret = '<MERQO_PROVISION_SECRET>'
   where slug = 'printkit';
   ```
   Set the same `MERQO_PROVISION_SECRET` on PrintKit's Vercel Preview and Production.
8. **Add yourself to the team** (SQL editor). Find your uuid in Auth → Users:
   ```sql
   insert into merqo.merqo_team (user_id) values ('<your-auth-user-uuid>');
   ```

## B. QKit (attach the metrics endpoint)

1. Review + merge PR **merqo-io/Qkit#11** (`feat: GET /api/merqo/metrics`).
2. QKit Vercel → Environment Variables → add `MERQO_METRICS_SECRET = <same secret>` → redeploy.
3. Verify:
   ```bash
   curl -H "Authorization: Bearer <MERQO_METRICS_SECRET>" https://<qkit-domain>/api/merqo/metrics
   ```
   → `200` JSON with `product: "qkit"` and the metric fields. `401` = secret mismatch.

## C. merqo (Vercel)

1. Vercel → New Project → import `merqo-io/merqo`.
2. Environment Variables (Production), **same Supabase project as QKit**.
   `Preview` points at the staging project instead; see `docs/STAGING.md`.
   - `NEXT_PUBLIC_SUPABASE_URL` = shared project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = anon key
   - `SUPABASE_SECRET_KEY` = service_role key
   - `NEXT_PUBLIC_BASE_URL` = `https://www.merqo.io`
3. Deploy. If the QKit domain wasn't final at step A.6, update `merqo.products`
   `app_url`/`metrics_url` now.
4. **Smoke**: open `/login`, sign in as the account you added to `merqo_team` →
   `/team` shows the QKit card with live numbers + totals; `/products` shows the
   catalog with a Join-waitlist control.

## Staging

Vercel `Preview` deployments run against a separate staging Supabase project,
and `staging.merqo.io` serves the `staging` branch. Setup and the
migration gate are in `docs/STAGING.md`. Before merging a PR that adds a
migration, apply it to staging first, merge the PR into `staging`, check it
on the auto-deployed staging host, then promote `staging` to `main` (merge
commit) and apply the migration to production. The flow for every kit is in
`docs/STAGING.md`.

## Notes

- **Custom domain (planned, not yet purchased):** intent is `merqo.io` for merqo
  and `qkit.merqo.io` for QKit, replacing the `*.vercel.app` domains above. Once
  bought, update `NEXT_PUBLIC_BASE_URL`, `merqo.products.app_url`/`metrics_url`,
  and QKit's own env accordingly.
- Rotate the secret by updating both the QKit Vercel env and `merqo.products.metrics_secret`.
- A future QKit `public`→`qkit` schema move is invisible to merqo (HTTP boundary).
- **Vendor membership sync**: apply `supabase/migrations/0005_vendor_link_sync.sql`
  (`pnpm dlx supabase db push`) before or with the merqo deploy that ships
  `syncVendorKits`. If the code ships first, the sync upsert fails on the
  missing `last_verified_at` column — degrades safely (logs, returns `[]`,
  vendor keeps seeing the existing empty state), but the feature is silently
  inert until the column exists. No QKit/LoopKit-side deploy ordering needed —
  their `/api/merqo/vendor-status` endpoints are already live.
- **Vendor tier display**: apply `supabase/migrations/0006_vendor_link_tier.sql`
  (`pnpm dlx supabase db push`) strictly BEFORE deploying this branch's code
  (not before-or-with, like 0005). `loadVendorContext()` now selects the `plan`
  column and throws loudly on any read error, so shipping code before the
  migration causes every login and `/dashboard` load to return 500, not a
  silently-missing badge.
- **In-app feedback & support**: apply `supabase/migrations/0007_feedback_and_support.sql`
  (`pnpm dlx supabase db push`) strictly BEFORE deploying this branch's code
  (same class as 0006, not before-or-with like 0005). `/admin`'s Overview page
  now reads `merqo.support_messages` via `listOpenSupportMessages()` on every
  load and throws loudly on any read error, so shipping code before the
  migration takes down the entire `/admin` Overview page with a 500, not just
  the new Feedback/Support surfaces.
- **QKit-LoopKit auto-award**: apply `supabase/migrations/0008_kit_events.sql`
  (`pnpm dlx supabase db push`) BEFORE QKit's `0051_emit_order_completed.sql`
  is applied — QKit's trigger calls `merqo.emit_metric`, which must already
  exist. No merqo code deploy needed; this is DB-only.
- **Customer Telegram connect (Phase B+D) — real manual setup, not automated
  by this repo:**
  1. Apply `supabase/migrations/0019_customer_telegram.sql`
     (`pnpm dlx supabase db push`) — widens `merqo.customers` and adds
     `merqo.telegram_link_tokens` plus the three Telegram-identity RPCs.
  2. Register one bot per environment with [@BotFather](https://t.me/BotFather):
     a staging bot and a production bot. Each bot serves customers, vendors
     and founder alerts. No kit holds a bot token: kits call merqo's
     `/api/merqo/notify-customer`, `/api/merqo/notify-vendor` and
     `/api/merqo/notify-founder`. Note each bot's token and username.
  3. Set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`,
     `TELEGRAM_WEBHOOK_SECRET` (any random string you choose) and
     `MERQO_FOUNDER_TELEGRAM_CHAT_ID` in merqo's Vercel env as Sensitive
     variables: the staging bot's values on **Preview** (`staging.merqo.io`,
     staging Supabase project, see [STAGING.md](STAGING.md)) and the
     production bot's values on **Production** (`www.merqo.io`). A bot has one
     webhook, so each environment needs its own bot and its own webhook
     secret (see [TELEGRAM.md](TELEGRAM.md)). Set `MERQO_CUSTOMER_SECRET`
     (any random string you choose) for Production, and a different value for
     Preview (staging). Then deploy.
  4. Set the **same** `MERQO_CUSTOMER_SECRET` value in the calling kit's
     own Vercel env (QKit first, per its own
     `2026-08-16-customer-telegram-connect.md` plan; LoopKit next) — this
     is a shared-bearer secret, one value known by merqo and every
     participating kit.
  5. **One-time `setWebhook` call per environment**, after step 3 is live in
     that environment (staging bot to `staging.merqo.io`, production bot to
     `www.merqo.io`):
     ```bash
     curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
       -d "url=https://<merqo-domain>/api/telegram/webhook" \
       -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
     ```
     Without this, Telegram never calls the webhook route at all — a
     customer's connect QR will render (once the calling kit ships its own
     side), but scanning it does nothing (no `/start` ever reaches merqo).
     Re-run this whenever the domain or the webhook secret changes.
     None of the above can be done by an agent — no real BotFather bot
     registration, Vercel env write, or outbound `setWebhook` call is
     available in this repo's tooling.
  6. Day-2 operations (health check, token rotation, bot ownership) are in
     [TELEGRAM.md](TELEGRAM.md).
- **Founder Telegram alerts (app-side) — real manual setup, not automated
  by this repo:** the server actions behind the Get-help and Feedback sheets
  send the alert through merqo's own bot after the row is stored. Migration
  `0054` removes the old `pg_net` triggers from `0029`, so no secret passes
  through `pg_net`'s publicly readable request queue.
  1. **Message merqo's own bot first, from your own Telegram account:**
     open `https://t.me/<TELEGRAM_BOT_USERNAME>` and send `/start` (or any
     message). Telegram's Bot API refuses to deliver to a chat id the bot has
     never been messaged by (`Forbidden: bot can't initiate conversation with
a user`).
  2. Get your own numeric Telegram chat id — message
     [@userinfobot](https://t.me/userinfobot) — and set it as the
     `MERQO_FOUNDER_TELEGRAM_CHAT_ID` Vercel env var (server-only, never
     `NEXT_PUBLIC_`). Unset or non-numeric means alerts are skipped; the
     submission itself still succeeds.
  3. Rotate the bot token (the old one was readable through `pg_net` while
     requests were queued): @BotFather, `/revoke`, then put the new value in
     `TELEGRAM_BOT_TOKEN` in Vercel and re-run `setWebhook` (the webhook
     secret is unchanged).
  4. After `0054` is applied and the new token is live, delete the Vault
     secrets in the Supabase SQL editor. Nothing else in this repo reads
     them, and Vault has no delete function, so remove the rows directly:
     ```sql
     delete from vault.secrets
     where name in ('telegram_bot_token', 'merqo_founder_telegram_chat_id');
     ```
     Then confirm with
     `select name from vault.secrets where name in ('telegram_bot_token', 'merqo_founder_telegram_chat_id');`,
     which must return 0 rows.
  5. Verify by submitting a Feedback or Get-help sheet.
  6. Submissions that arrive through a kit's own call to the
     `submit_support_message` / `submit_vendor_feedback` RPCs no longer
     alert, because only merqo's own server actions send them.
