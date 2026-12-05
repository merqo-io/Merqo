import { randomUUID } from "node:crypto";

const TELEGRAM_API = "https://api.telegram.org";

/**
 * Sends a Telegram message to `chatId` via the Bot API's `sendMessage`.
 * Never throws: a missing bot token or a fetch failure resolves `false`
 * (Telegram is optional infra, never a hard dependency for the calling
 * kit's real event). Resolves `true` only when the Bot API replies 2xx
 * with `ok: true`, i.e. Telegram accepted the message; Telegram has no
 * delivery receipts for bot messages. An optional `button` attaches one
 * inline URL button under the message.
 */
export async function sendTelegramMessage(
  chatId: number,
  text: string,
  button?: { text: string; url: string },
): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: { "content-type": "application/json" },
      // Stops Telegram's server-side preview fetch from opening links in
      // `text`, which would register as a customer tap.
      body: JSON.stringify({
        chat_id: chatId,
        text,
        link_preview_options: { is_disabled: true },
        ...(button && {
          reply_markup: { inline_keyboard: [[button]] },
        }),
      }),
    });
    if (!res.ok) return false;
    const json: unknown = await res.json().catch(() => null);
    return (
      typeof json === "object" &&
      json !== null &&
      (json as { ok?: unknown }).ok === true
    );
  } catch {
    console.error("sendTelegramMessage failed");
    return false;
  }
}

/**
 * A short-lived, single-use account-linking token for the Telegram deep
 * link (`t.me/<bot>?start=<token>`). Telegram's own deep-link payload
 * constraint (not a design choice): `[A-Za-z0-9_-]{1,64}`. A hex UUID
 * (32 chars, no dashes) comfortably satisfies both the charset and the
 * length cap while staying unguessable.
 */
export function generateLinkToken(): string {
  return randomUUID().replace(/-/g, "");
}
