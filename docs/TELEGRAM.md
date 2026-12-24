# Telegram bot: setup and day-2 operations

merqo runs one Telegram bot. It sends customer order and reward updates,
vendor alerts and founder alerts (Feedback and Get-help sheets). No other kit
holds a bot token; kits call merqo's `/api/merqo/notify-customer` and
`/api/merqo/notify-vendor` instead (and `/api/merqo/notify-founder` for
founder alerts, below). A kit can ask
`/api/merqo/vendor-connect-status` whether a vendor is connected.

First-time setup steps are in [DEPLOY.md](DEPLOY.md) (Customer Telegram connect
and Founder Telegram alerts). This file covers running the bot after that.

## Where the bot's values live

| Value           | Where                                                      | Used by                        |
| --------------- | ---------------------------------------------------------- | ------------------------------ |
| Bot token       | Vercel `TELEGRAM_BOT_TOKEN` (merqo, per environment)       | app: replies, customer updates |
| Bot username    | Vercel `TELEGRAM_BOT_USERNAME` (merqo, per environment)    | connect QR deep links          |
| Webhook secret  | Vercel `TELEGRAM_WEBHOOK_SECRET` and the `setWebhook` call | `/api/telegram/webhook`        |
| Founder chat id | Vercel `MERQO_FOUNDER_TELEGRAM_CHAT_ID`                    | founder alerts (app server)    |

The token lives only in Vercel. Rotating it needs a new `TELEGRAM_BOT_TOKEN` and
a `setWebhook` re-run.

Keep every value in your password manager. Never paste the token into a repo,
an issue, a chat or a screenshot.

## Owner account

- The bot belongs to the Telegram account that created it in @BotFather. Losing
  that account means losing control of the bot.
- Turn on Telegram two-step verification (Settings, Privacy and Security,
  Two-Step Verification) on that account.
- To hand the bot to another account later: @BotFather, `/mybots`, pick the
  bot, Bot Settings, Transfer Ownership. Telegram requires two-step
  verification on the current owner for this.

## Health check

Run when alerts or customer updates seem to stop:

```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getWebhookInfo"
```

- `url` should be `https://www.merqo.io/api/telegram/webhook`.
- `pending_update_count` above a few, or a recent `last_error_message`, means
  Telegram cannot reach the webhook or the route is failing. Check the merqo
  Vercel logs for `/api/telegram/webhook`. A `401` there means the webhook
  secret in Vercel and in `setWebhook` differ: re-run `setWebhook` (DEPLOY.md).
- `401` for every call, and customer connect answering `500`, means the
  `TELEGRAM_*` variables are missing from merqo's Production env (the
  2026-10-08 Vercel team move left them behind). Re-add all three, redeploy,
  then re-run `setWebhook`.
- Founder alerts only: check `select * from net._http_response order by created desc limit 5;`
  in the SQL Editor. `403` means you have not messaged the bot from your own
  account yet.

## Rotate the token (leaked, or routine)

Do the steps in this order:

1. @BotFather, `/mybots`, pick the bot, API Token, **Revoke current token**.
   The old token stops working at once, so both features are down until step 4.
2. Vercel, merqo project, Environment Variables: set `TELEGRAM_BOT_TOKEN` to the
   new value (Production). Redeploy production.
3. Supabase SQL Editor (production):
   ```sql
   select vault.update_secret(
     (select id from vault.secrets where name = 'telegram_bot_token'),
     '<new token>'
   );
   ```
4. Re-run the `setWebhook` call from DEPLOY.md with the new token.
5. Run the health check above, then send `/privacy` to the bot and expect a reply.

## Rotate the webhook secret

1. Set a new `TELEGRAM_WEBHOOK_SECRET` in Vercel (Production) and redeploy.
2. Re-run `setWebhook` with the same token and the new secret.

Between the two steps Telegram's calls are rejected. Telegram retries them, so
nothing is lost if step 2 follows within minutes.

## Change the bot's name, picture or commands

@BotFather, `/mybots`, pick the bot, Edit Bot. Changing the display name or
picture needs no code change. Changing the **username** breaks every printed
connect QR and needs a new `TELEGRAM_BOT_USERNAME` and a redeploy; avoid it.

## Staging and previews

A bot has exactly one webhook, so each environment has its own bot. Vercel
Preview (`staging.merqo.io`, staging Supabase project) holds the staging bot's
`TELEGRAM_*` values and `MERQO_FOUNDER_TELEGRAM_CHAT_ID`; Production
(`www.merqo.io`) holds the production bot's. Each environment has its own webhook
secret and its own `setWebhook` call pointing at that environment's
`/api/telegram/webhook`. Each bot serves customers, vendors and founder alerts.
If an environment lacks the values, the app skips every Telegram send
(`sendTelegramMessage` returns early) and the customer connect QR answers `500`.

## Founder alerts from kits (`notify-founder`)

Merqo's own Feedback and Get-help sheets alert the founder from their server
actions. A kit that stores a help request or feedback through the
`submit_support_message` / `submit_vendor_feedback` RPC must then call
`POST /api/merqo/notify-founder`. The endpoint inserts nothing, never accepts a
destination (it always sends to `MERQO_FOUNDER_TELEGRAM_CHAT_ID`) and returns
`200 {"ok":true,"sent":<bool>}` once the body validates, even when the chat id
is unset. Call it fire-and-forget; a failure must not fail the user's submit.

Headers: `Authorization: Bearer <MERQO_CUSTOMER_SECRET>`,
`Content-Type: application/json`. Errors: `401` bad secret, `400` invalid
body, `429` rate limited.

Help request body:

```json
{ "kind": "support", "kit_slug": "qkit", "category": "bug", "body": "..." }
```

Feedback body (`message` optional or null):

```json
{ "kind": "feedback", "kit_slug": "qkit", "nps": 9, "message": "..." }
```

Print failure body, for a vendor whose labels are failing:

```json
{
  "kind": "print_failure",
  "kit_slug": "printkit",
  "vendor_id": "3f2b8c1e-9a4d-4e7b-8c2a-1d5f6e7a8b9c",
  "count": 3,
  "reason": "printer_offline"
}
```

It sends
`Printing failed (printkit): 3 labels, vendor <vendor_id>, last reason printer_offline.`
There is no free-text field, so customer data cannot be sent; unknown keys are
dropped. `reason` is one of `expired`, `printer_offline`, `driver_error`,
`device_reported_error`, `unrouted` or `unknown`. A job the vendor cancelled
must not be reported.

Limits: `kit_slug` and `category` 1-64 characters, `body` and `message` 1-3000,
`nps` an integer 0-10, `vendor_id` a UUID, `count` an integer 1-10000. All
values are sent as plain text.

## Limits

- About 30 messages a second across all chats, and 1 a second to one chat.
- A customer who blocks the bot makes sends to them fail with `403`. The app
  logs and ignores it; `/stop` is the supported way out.
