import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/server";
import { sendTelegramMessage } from "@/lib/telegram";

export const revalidate = 0;

const START_PREFIX = "/start ";

/**
 * The leading command word of a message, normalised — `/privacy@merqobot arg`
 * and `  /PRIVACY ` both resolve to `/privacy`. Returns undefined for a
 * non-command message.
 */
function commandOf(text: string | undefined): string | undefined {
  const first = text?.trim().split(/\s+/, 1)[0]?.toLowerCase();
  if (!first?.startsWith("/")) return undefined;
  return first.split("@", 1)[0];
}

/**
 * `/privacy` reply: links to the end-customer notice + Privacy Policy. The
 * notice is a plain-language disclosure, not a contract — there's no ToS
 * binding an end-customer.
 */
function privacyReply(origin: string): string {
  return [
    "merqo sends you order and reward updates on behalf of the shop you bought from.",
    "",
    `How your information is used: ${origin}/legal/end-customer-notice`,
    `Full Privacy Policy: ${origin}/legal/privacy`,
    "",
    "Reply /stop to stop these messages.",
  ].join("\n");
}

/**
 * Customer `/start` connect reply: unlike `privacyReply`, which is only
 * ever requested explicitly via `/privacy`, this fires as soon as a
 * customer connects — so it's the one place that must surface who Merqo
 * is and how to opt out without the customer asking first.
 */
function customerConnectReply(origin: string): string {
  return [
    "You're connected! We'll notify you here about your order/reward activity.",
    "",
    `merqo is the software your vendor uses to send you these updates. Read more: ${origin}/legal/end-customer-notice`,
    "Reply /stop to stop these messages.",
  ].join("\n");
}

/**
 * `/stop`: clears `consent_given_at` (and any queued `pending_notify_ref`)
 * for the `merqo.customers` row(s) linked to this Telegram chat. Both
 * notify-customer lookup modes then stop resolving the chat — the
 * `notify_ref` path because its ref is cleared, the `phone` path because
 * `find_customer_telegram_by_phone` guards on `consent_given_at` (0026).
 * Keyed on the incoming `chat_id` alone — no vendor scope, because one chat
 * can be linked under several vendors and `/stop` opts out of all of them.
 * The customers table has no direct write grant (0018/0019), so this goes
 * through a SECURITY DEFINER RPC. A `/stop` from a chat that was never
 * connected clears nothing and still gets the same confirmation.
 */
async function handleStop(chatId: number): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase.rpc("clear_customer_consent_by_telegram", {
    p_telegram_chat_id: chatId,
  });
  if (error) {
    console.error(
      "telegram webhook: clear_customer_consent_by_telegram failed",
      error.message,
    );
    throw new Error("Consent could not be cleared");
  }
  await sendTelegramMessage(
    chatId,
    "You're unsubscribed. This bot will no longer send you order or reward updates. " +
      "The shop you bought from still has your order details. Contact them directly about your order.",
  );
}

/**
 * Constant-time check of Telegram's `X-Telegram-Bot-Api-Secret-Token`
 * header against `TELEGRAM_WEBHOOK_SECRET` (configured on this bot's
 * `setWebhook` call — see docs/DEPLOY.md's deploy notes). Mandatory, not
 * optional: without it, anyone who discovers this URL could POST fake
 * Updates and link arbitrary chats to a vendor's customer. Fails closed
 * when the secret isn't configured at all. This is merqo's OWN third bot
 * — distinct from qkit's/loopkit's own Phase A vendor-alert bots — so this
 * secret is never shared with either of them.
 */
function secretOk(request: Request): boolean {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) return false;
  const header = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  const provided = Buffer.from(header);
  const expected = Buffer.from(secret);
  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  );
}

// Only the shape this route actually reads out of a Telegram Update —
// everything else Telegram sends (edited_message, callback_query, etc.) is
// simply ignored, not validated.
const updateSchema = z.object({
  message: z
    .object({
      text: z.string().optional(),
      chat: z.object({ id: z.number() }),
    })
    .optional(),
});

/**
 * Resolves a `/start <token>` deep link: looks up the token (service-role —
 * merqo.telegram_link_tokens has no client-read policy at all). A missing
 * token stays silent, since a second Start after a successful connect must not
 * look like a failure. An expired one gets a reply saying how to get a new one
 * and is neither consumed nor linked. Otherwise the token is atomically
 * consumed before linking the chat. A failed link requires a fresh token.
 * Branches on the token's `kind`: `'customer'` links via the
 * merqo.upsert_customer_telegram RPC, a distinct insert path from the
 * phone-keyed merqo.upsert_customer RPC — a customer connecting this way
 * has no phone yet, so the row is keyed purely on (vendor_id,
 * telegram_chat_id). `'vendor'` links via a plain upsert on
 * merqo.vendor_telegram — that table grants service_role a direct table
 * write (no RPC indirection needed, unlike customers which has zero
 * grants to anyone) and is keyed on its own `vendor_id` primary key. Any
 * failure here is caught by the caller and logged, never surfaced to
 * Telegram as a non-200.
 */
async function handleStart(
  token: string,
  chatId: number,
  origin: string,
): Promise<void> {
  if (!token) return;
  const supabase = await createServiceClient();

  const { data: linkToken } = await supabase
    .from("telegram_link_tokens")
    .select("vendor_id, notify_ref, expires_at, kind")
    .eq("token", token)
    .maybeSingle();

  if (!linkToken) return;
  if (new Date(linkToken.expires_at).getTime() < Date.now()) {
    await sendTelegramMessage(
      chatId,
      linkToken.kind === "vendor"
        ? "This code has expired. Go back to your profile and get a new one."
        : "This link has expired. Go back to your order page and connect again.",
    );
    return;
  }

  // A returning delete makes concurrent redemptions compete for one row.
  const { data: claimed, error: claimError } = await supabase
    .from("telegram_link_tokens")
    .delete()
    .eq("token", token)
    .select("token")
    .maybeSingle();
  if (claimError || !claimed) return;

  if (linkToken.kind === "vendor") {
    const { error: upsertError } = await supabase
      .from("vendor_telegram")
      .upsert(
        { vendor_id: linkToken.vendor_id, chat_id: chatId },
        { onConflict: "vendor_id" },
      );
    if (upsertError) {
      console.error(
        "telegram webhook: vendor_telegram upsert failed",
        upsertError.message,
      );
      return;
    }
  } else {
    const { error: rpcError } = await supabase.rpc("upsert_customer_telegram", {
      p_vendor_id: linkToken.vendor_id,
      p_telegram_chat_id: chatId,
      p_notify_ref: linkToken.notify_ref,
    });
    if (rpcError) {
      console.error(
        "telegram webhook: upsert_customer_telegram failed",
        rpcError.message,
      );
      return;
    }
  }

  await sendTelegramMessage(
    chatId,
    linkToken.kind === "vendor"
      ? "Your Telegram is connected! We'll alert you here about new activity for your shop."
      : customerConnectReply(origin),
  );
}

export async function POST(request: Request): Promise<Response> {
  if (!secretOk(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    // Not a real Telegram payload — nothing to do, but still ack so nothing
    // upstream retries a body that will never parse.
    return NextResponse.json({ ok: true });
  }

  const parsed = updateSchema.safeParse(json);
  const message = parsed.success ? parsed.data.message : undefined;

  if (message?.text?.startsWith(START_PREFIX)) {
    const token = message.text.slice(START_PREFIX.length).trim();
    try {
      await handleStart(token, message.chat.id, new URL(request.url).origin);
    } catch (err) {
      // Internal failure resolving/linking — log it, but Telegram retries
      // aggressively on any non-2xx, so this must never surface as one.
      console.error("telegram webhook: /start handling failed", err);
    }
  } else if (message) {
    const cmd = commandOf(message.text);
    try {
      if (cmd === "/privacy") {
        await sendTelegramMessage(
          message.chat.id,
          privacyReply(new URL(request.url).origin),
        );
      } else if (cmd === "/stop") {
        await handleStop(message.chat.id);
      }
    } catch (err) {
      // Consent changes are idempotent and must be retried until persisted.
      console.error(`telegram webhook: ${cmd} handling failed`, err);
      if (cmd === "/stop") {
        return NextResponse.json({ error: "Please retry" }, { status: 503 });
      }
    }
  }

  return NextResponse.json({ ok: true });
}
