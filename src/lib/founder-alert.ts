import { sendTelegramMessage } from "@/lib/telegram";

/**
 * Sends a founder alert to the chat in `MERQO_FOUNDER_TELEGRAM_CHAT_ID`.
 * Never throws and resolves `false` when unconfigured: an alert is a
 * best-effort side effect and must never fail the submission that caused it.
 * Runs in the app (not a database trigger) so the bot token never passes
 * through pg_net's PUBLIC-readable request queue.
 */
export async function notifyFounder(text: string): Promise<boolean> {
  const raw = process.env.MERQO_FOUNDER_TELEGRAM_CHAT_ID;
  if (!raw) return false;
  const chatId = Number(raw);
  if (!Number.isSafeInteger(chatId)) return false;
  try {
    return await sendTelegramMessage(chatId, text);
  } catch (err) {
    console.error(
      "notifyFounder failed",
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}

export function supportAlertText(
  category: string,
  body: string,
  kitSlug = "merqo",
): string {
  return `New help request (${kitSlug}), category "${category}":\n${body}`;
}

export function vendorFeedbackAlertText(
  kitSlug: string,
  nps: number,
  message: string | null | undefined,
): string {
  const suffix = message ? ":\n" + message : "";
  return `New feedback on ${kitSlug}, NPS ${nps}${suffix}`;
}

export function hubFeedbackAlertText(
  nps: number,
  message: string | null | undefined,
): string {
  const suffix = message ? ":\n" + message : "";
  return `New feedback on Merqo hub, NPS ${nps}${suffix}`;
}
