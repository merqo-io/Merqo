import { planLabel } from "@/lib/pricing/format";
import { CONTACT_EMAIL, escapeHtml } from "./plan-renewal-reminder";

type Email = { subject: string; text: string; html: string };

interface Input {
  planSlug: string;
  dashboardUrl: string | null;
}

function planName(slug: string): string {
  const label = planLabel(slug);
  return slug === "event_pass" ? label : `${label} plan`;
}

function email(
  subject: string,
  lines: string[],
  dashboardUrl: string | null,
): Email {
  const paragraphs = lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("");
  const link = dashboardUrl
    ? `<p><a href="${escapeHtml(dashboardUrl)}">Open your dashboard</a></p>`
    : "";
  const plainLink = dashboardUrl ? `${dashboardUrl}\n` : "";
  return {
    subject,
    text: `${lines.join("\n\n")}\n${plainLink}`,
    html: `${paragraphs}${link}`,
  };
}

/** Sent once, when a PayNow order's grant is recorded. */
export function buildPlanStarted({ planSlug, dashboardUrl }: Input): Email {
  const name = planName(planSlug);
  return email(
    `Payment confirmed for your Merqo ${name}`,
    [
      `Your payment for the Merqo ${name} is confirmed. Your dashboard shows the date it is active until.`,
      `Questions? Contact us at ${CONTACT_EMAIL}.`,
    ],
    dashboardUrl,
  );
}

/** Sent when staff reject a payment the vendor marked as paid. */
export function buildPaymentNotFound({ planSlug, dashboardUrl }: Input): Email {
  const name = planName(planSlug);
  return email(
    `Payment not found for your Merqo ${name}`,
    [
      `We could not find your PayNow payment for the Merqo ${name}, so we cancelled the order. Nothing was started.`,
      `If you did pay, contact us at ${CONTACT_EMAIL} with the date and amount. To try again, order from your dashboard.`,
    ],
    dashboardUrl,
  );
}
