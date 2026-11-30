# Merqo — Deploy & Attach Runbook

**Apply migration 0052 before deploying the plan-orders interval and founder code**: the code selects `plan_orders.interval` and `plan_orders.founder` everywhere, so deploying first breaks every plan order read.

The initial attach steps and default domains below record the original bootstrap. For an existing installation, do not repeat the registry INSERT or merge step. Apply every pending numbered migration before deploying dependent application code, and verify current domains and environment scopes in the deployment dashboard. The kit-local Phase A bots were retired in favor of Merqo's shared bot; existing installations reuse that bot rather than registering another one.

One shared Supabase project (renamed **merqo**), schema per kit. merqo tables in
`merqo.*`, qkit in `public.*`. merqo pulls qkit metrics over HTTP (bearer secret),
never a direct cross-schema query.

Do the steps in order: **A (Supabase) → B (qkit attach) → C (merqo on Vercel)**.
The metrics secret is shared: the SAME value goes in qkit's Vercel env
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
6. **Seed the qkit registry row** (SQL editor) — replace the secret placeholder:
   ```sql
   insert into merqo.products (slug, name, status, app_url, metrics_url, metrics_secret)
   values ('qkit', 'Merqo qkit — Queue', 'live',
           'https://qkit.merqo.io',
           'https://qkit.merqo.io/api/merqo/metrics',
           '<MERQO_METRICS_SECRET>');
   ```
7. **Point printkit at its entitlement push** (after `0042` is applied). printkit is a
   push-only row: replace the placeholder and use the printkit URL for the database
   (staging `https://printkit-staging.merqo.io`, production `https://printkit.merqo.io`):
   ```sql
   update merqo.products
   set app_url = 'https://printkit.merqo.io',
       provision_secret = '<MERQO_PROVISION_SECRET>'
   where slug = 'printkit';
   ```
   Set the same `MERQO_PROVISION_SECRET` on printkit's Vercel Preview and Production.
8. **Add yourself to the team** (SQL editor). Find your uuid in Auth → Users:
   ```sql
   insert into merqo.merqo_team (user_id) values ('<your-auth-user-uuid>');
   ```

## B. qkit (attach the metrics endpoint)

1. Review + merge PR **merqo-io/Qkit#11** (`feat: GET /api/merqo/metrics`).
2. qkit Vercel → Environment Variables → add `MERQO_METRICS_SECRET = <same secret>` → redeploy.
3. Verify:
   ```bash
   curl -H "Authorization: Bearer <MERQO_METRICS_SECRET>" https://<qkit-domain>/api/merqo/metrics
   ```
   → `200` JSON with `product: "qkit"` and the metric fields. `401` = secret mismatch.

## C. merqo (Vercel)

1. Vercel → New Project → import `merqo-io/merqo`.
2. Environment Variables (Production), **same Supabase project as qkit**.
   `Preview` points at the staging project instead; see `docs/STAGING.md`.
   - `NEXT_PUBLIC_SUPABASE_URL` = shared project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = anon key
   - `SUPABASE_SECRET_KEY` = service_role key
   - `NEXT_PUBLIC_BASE_URL` = `https://www.merqo.io`
3. Deploy. If the qkit domain wasn't final at step A.6, update `merqo.products`
   `app_url`/`metrics_url` now.
4. **Smoke**: open `/login`, sign in as the account you added to `merqo_team` →
   `/team` shows the qkit card with live numbers + totals; `/products` shows the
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
  and `qkit.merqo.io` for qkit, replacing the `*.vercel.app` domains above. Once
  bought, update `NEXT_PUBLIC_BASE_URL`, `merqo.products.app_url`/`metrics_url`,
  and qkit's own env accordingly.
- Rotate the secret by updating both the qkit Vercel env and `merqo.products.metrics_secret`.
- A future qkit `public`→`qkit` schema move is invisible to merqo (HTTP boundary).
- **Vendor membership sync**: apply `supabase/migrations/0005_vendor_link_sync.sql`
  (`pnpm dlx supabase db push`) before or with the merqo deploy that ships
  `syncVendorKits`. If the code ships first, the sync upsert fails on the
  missing `last_verified_at` column — degrades safely (logs, returns `[]`,
  vendor keeps seeing the existing empty state), but the feature is silently
  inert until the column exists. No qkit/loopkit-side deploy ordering needed —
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
- **qkit-loopkit auto-award**: apply `supabase/migrations/0008_kit_events.sql`
  (`pnpm dlx supabase db push`) BEFORE qkit's `0051_emit_order_completed.sql`
  is applied — qkit's trigger calls `merqo.emit_metric`, which must already
  exist. No merqo code deploy needed; this is DB-only.
- **Customer Telegram connect (Phase B+D) — real manual setup, not automated
  by this repo:**
  1. Apply `supabase/migrations/0019_customer_telegram.sql`
     (`pnpm dlx supabase db push`) — widens `merqo.customers` and adds
     `merqo.telegram_link_tokens` plus the three Telegram-identity RPCs.
  2. Register the bot with [@BotFather](https://t.me/BotFather). It is the
     family's only bot: no kit holds a bot token, kits call merqo's
     `/api/merqo/notify-customer` and `/api/merqo/notify-vendor`. Note the
     bot token and the username you set.
  3. Set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` and
     `TELEGRAM_WEBHOOK_SECRET` (any random string you choose) in merqo's
     Vercel env as Sensitive variables, **Production only**. A bot has one
     webhook, so staging and previews must not share it (see
     [TELEGRAM.md](TELEGRAM.md)). Set `MERQO_CUSTOMER_SECRET` (any random
     string you choose) for Production, and a different value for Preview
     (staging). Then deploy.
  4. Set the **same** `MERQO_CUSTOMER_SECRET` value in the calling kit's
     own Vercel env (qkit first, per its own
     `2026-08-16-customer-telegram-connect.md` plan; loopkit next) — this
     is a shared-bearer secret, one value known by merqo and every
     participating kit.
  5. **One-time `setWebhook` call**, after step 3 is live:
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
- **Founder Telegram alerts (migration `0029`) — real manual setup, not
  automated by this repo:**
  1. Apply `supabase/migrations/0029_founder_telegram_alerts.sql`
     (`pnpm dlx supabase db push`) — enables `pg_net` + `supabase_vault`
     and adds the three AFTER INSERT triggers. Safe to deploy before the
     Vault secrets below are set: `merqo.notify_founder_telegram()` reads
     `vault.decrypted_secrets` and simply no-ops if either row is missing.
  2. **Message merqo's own bot first, from your own Telegram account:**
     open `https://t.me/<TELEGRAM_BOT_USERNAME>` and send `/start` (or any
     message). This step is not optional — Telegram's Bot API refuses to
     deliver a message to any chat id the bot has never been messaged by
     (`Forbidden: bot can't initiate conversation with a user`), and
     `merqo.notify_founder_telegram()` has no way to surface that failure
     back to you. Getting a chat id from a different bot (the next step)
     does not satisfy this — it has to be _this_ bot, messaged by you.
  3. Get your own numeric Telegram chat id — message
     [@userinfobot](https://t.me/userinfobot) (a separate, unrelated bot;
     this step is just how you look up the number, it doesn't connect
     anything) — then, in the Supabase SQL editor, store it plus the
     **same** bot token already set as merqo's `TELEGRAM_BOT_TOKEN` Vercel
     env var (reuse the existing bot from the Customer Telegram connect
     section above — no new bot registration needed):
     ```sql
     select vault.create_secret('<TELEGRAM_BOT_TOKEN value>', 'telegram_bot_token');
     select vault.create_secret('<your numeric chat id>', 'merqo_founder_telegram_chat_id');
     ```
     No app-side env var or Vercel deploy is needed for this feature — the
     trigger runs entirely inside Postgres via `pg_net`.
  4. Verify by submitting a Feedback or Get-help sheet. A direct helper test is available only to the database owner in the SQL editor after migration `0034`; service and public RPC callers cannot invoke it:
     ```sql
     select merqo.notify_founder_telegram('test alert');
     ```
     A missing Telegram message despite completing step 2 means the
     secret names/values in step 3 don't match — `pg_net` requests can be
     inspected in `net._http_response` for the actual HTTP status
     (`403`/`Forbidden` specifically means step 2 wasn't actually done).
  5. Rotate either value later with
     `select vault.update_secret(id, '<new value>')` (find `id` via
     `select id, name from vault.secrets where name = '...'`) — never by
     re-running `create_secret` with the same name, which errors on the
     unique name constraint.
