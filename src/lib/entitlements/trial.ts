export const TRIAL_DAYS = 30;
export const TRIAL_LOOKUPS_PER_RUN = 25;
export const TRIAL_REMINDER_DAYS = 3;
// Wider than one day so a late or skipped cron run cannot miss a trial.
export const TRIAL_REMINDER_MIN_DAYS = 1;

const DAY_MS = 86_400_000;
const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

export interface TrialInput {
  status: string;
  endsAt: string;
}

/** Same person, same key: lowercase and trim, drop a +tag, and for Gmail also
 *  the dots in the local part. */
export function normalizeEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const at = clean.lastIndexOf("@");
  if (at < 1) return clean;
  const domain = clean.slice(at + 1);
  let local = clean.slice(0, at).split("+")[0];
  if (GMAIL_DOMAINS.has(domain)) local = local.replaceAll(".", "");
  if (local === "") return clean;
  return `${local}@${domain}`;
}

export function isTrialLive(trial: TrialInput, nowMs: number): boolean {
  return (
    (trial.status === "active" || trial.status === "overridden") &&
    Date.parse(trial.endsAt) > nowMs
  );
}

export function trialDaysLeft(trial: TrialInput, nowMs: number): number {
  if (!isTrialLive(trial, nowMs)) return 0;
  return Math.ceil((Date.parse(trial.endsAt) - nowMs) / DAY_MS);
}

/** UEN as PayKit stores it: no spaces, uppercase; null when nothing is left. */
export function normalizePaynowUen(uen: string): string | null {
  return uen.replace(/\s+/g, "").toUpperCase() || null;
}

/** Singapore mobile as 8 digits, or null when it is not one. */
export function normalizePaynowMobile(mobile: string): string | null {
  let digits = mobile.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("65")) digits = digits.slice(2);
  return /^\d{8}$/.test(digits) ? digits : null;
}
