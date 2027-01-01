import { GRACE_DAYS } from "@/lib/entitlements/lifecycle";
import { sgDate } from "@/lib/plan-orders/renewal";

export const CONTACT_EMAIL = "team@merqo.io";
const DAY_MS = 86_400_000;

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** The one email sent when a hand-renewed plan's renewal window opens.
 *  `renewUrl` is the dashboard the vendor can order this plan from, or null
 *  when they cannot, in which case the email asks them to contact us. */
export function buildPlanRenewalReminder(input: {
  planName: string;
  endsAtIso: string;
  renewUrl: string | null;
}): { subject: string; text: string; html: string } {
  const { planName, endsAtIso, renewUrl } = input;
  const endMs = Date.parse(endsAtIso);
  const title = `Your Merqo ${planName} plan ends on ${sgDate(endMs)}`;
  const lines = [
    `${title}. It does not renew automatically.`,
    `If you do not renew, it stays on for ${GRACE_DAYS} more days, until ${sgDate(endMs + GRACE_DAYS * DAY_MS)}. After that its paid features turn off.`,
  ];
  const ask = renewUrl
    ? `You can renew now by PayNow, under "Pay for a plan" on your dashboard. The new period starts when this one ends, so you keep the days you have already paid for.`
    : `To renew, contact us at ${CONTACT_EMAIL}.`;
  const body = [...lines, ask];
  const paragraphs = body.map((l) => `<p>${escapeHtml(l)}</p>`).join("");
  const link = renewUrl ? `${renewUrl}\n` : "";
  return {
    subject: title,
    text: `${body.join("\n\n")}\n${link}`,
    html: renewUrl
      ? `${paragraphs}<p><a href="${escapeHtml(renewUrl)}">Renew your plan</a></p>`
      : paragraphs,
  };
}
