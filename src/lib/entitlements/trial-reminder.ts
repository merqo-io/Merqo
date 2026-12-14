import { emailConfigured, sendEmail } from "@/lib/email/resend";
import { buildTrialEndReminder } from "@/lib/email/trial-end-reminder";
import { KITS } from "@/lib/kits";
import { TRIAL_REMINDER_DAYS } from "./trial";
import { loadTrialsDueReminder, markTrialReminderSent } from "./trial-store";

const DAY_MS = 86_400_000;

export interface ReminderSummary {
  due: number;
  sent: number;
  failed: number;
  skipped?: "email_not_configured";
}

function upgradeUrl(): string {
  const paykit = KITS.find((k) => k.slug === "paykit");
  return `${paykit?.href ?? "https://paykit.merqo.io"}/dashboard/plan`;
}

/** Emails vendors whose trial ends 2 to 3 days from now. The daily cadence plus
 *  reminder_sent_at keep it to one email each; a failed send stays unmarked and
 *  is retried while the trial is still inside the window. */
export async function runTrialReminders(
  nowMs: number = Date.now(),
): Promise<ReminderSummary> {
  if (!emailConfigured()) {
    return { due: 0, sent: 0, failed: 0, skipped: "email_not_configured" };
  }
  const due = await loadTrialsDueReminder(
    new Date(nowMs + (TRIAL_REMINDER_DAYS - 1) * DAY_MS),
    new Date(nowMs + TRIAL_REMINDER_DAYS * DAY_MS),
  );
  const summary: ReminderSummary = { due: due.length, sent: 0, failed: 0 };
  for (const d of due) {
    try {
      await sendEmail({
        to: d.email,
        ...buildTrialEndReminder(d.endsAt, upgradeUrl()),
      });
    } catch (err) {
      summary.failed += 1;
      console.error("trial reminder: send failed", err);
      continue;
    }
    try {
      await markTrialReminderSent(d.trialId);
      summary.sent += 1;
    } catch (err) {
      summary.failed += 1;
      console.error("trial reminder: mark failed", err);
    }
  }
  return summary;
}
