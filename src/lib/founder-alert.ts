import { formatMoney } from "@merqo/ui";
import { intervalLabel, planLabel } from "@/app/admin/plan-orders/order-label";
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

/**
 * PrintKit's job failure reasons, less `cancelled` (a vendor withdrawing a job
 * is not a fault), plus `unknown` for a failure it cannot classify.
 */
export const PRINT_FAILURE_REASONS = [
  "expired",
  "printer_offline",
  "driver_error",
  "device_reported_error",
  "unrouted",
  "unknown",
] as const;

export function printFailureAlertText(
  kitSlug: string,
  vendorId: string,
  count: number,
  reason: (typeof PRINT_FAILURE_REASONS)[number],
): string {
  const labels = count === 1 ? "label" : "labels";
  return `Printing failed (${kitSlug}): ${count} ${labels}, vendor ${vendorId}, last reason ${reason}.`;
}

/** Names the order, never the vendor. `origin` is this site's, or null. */
export function planOrderClaimedAlertText(
  order: {
    id: string;
    planSlug: string;
    amountCents: number;
    interval: string;
  },
  origin: string | null,
): string {
  const billing = intervalLabel(order.planSlug, order.interval);
  const plan = planLabel(order.planSlug) + (billing ? ` (${billing})` : "");
  const link = origin ? `\n${origin}/admin/plan-orders` : "";
  return `Plan payment marked as paid: ${plan}, ${formatMoney(order.amountCents)}, order ${order.id}.${link}`;
}

export function hubFeedbackAlertText(
  nps: number,
  message: string | null | undefined,
): string {
  const suffix = message ? ":\n" + message : "";
  return `New feedback on Merqo hub, NPS ${nps}${suffix}`;
}
