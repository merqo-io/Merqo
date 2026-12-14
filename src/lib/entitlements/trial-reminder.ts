import { emailConfigured, sendEmail } from "@/lib/email/resend";
import { buildTrialEndReminder } from "@/lib/email/trial-end-reminder";
import { KITS } from "@/lib/kits";
import { TRIAL_REMINDER_DAYS, TRIAL_REMINDER_MIN_DAYS } from "./trial";
import {
  claimTrialReminder,
  loadTrialsDueReminder,
  releaseTrialReminder,
} from "./trial-store";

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

/** Emails vendors whose trial ends 1 to 3 days from now. A trial is claimed
 *  (reminder_sent_at) before sending so runs cannot double send; a failed send
 *  releases the claim so the next run retries while the trial is in the window. */
export async function runTrialReminders(
  nowMs: number = Date.now(),
): Promise<ReminderSummary> {
  if (!emailConfigured()) {
    return { due: 0, sent: 0, failed: 0, skipped: "email_not_configured" };
  }
  const due = await loadTrialsDueReminder(
    new Date(nowMs + TRIAL_REMINDER_MIN_DAYS * DAY_MS),
    new Date(nowMs + TRIAL_REMINDER_DAYS * DAY_MS),
  );
  const summary: ReminderSummary = { due: due.length, sent: 0, failed: 0 };
  for (const d of due) {
    try {
      if (!(await claimTrialReminder(d.trialId))) continue;
    } catch (err) {
      summary.failed += 1;
      console.error("trial reminder: claim failed", err);
      continue;
    }
    try {
      await sendEmail({
        to: d.email,
        ...buildTrialEndReminder(d.endsAt, upgradeUrl(), nowMs),
      });
      summary.sent += 1;
    } catch (err) {
      summary.failed += 1;
      console.error("trial reminder: send failed", err);
      await releaseTrialReminder(d.trialId).catch((e) =>
        console.error("trial reminder: release failed", e),
      );
    }
  }
  return summary;
}
