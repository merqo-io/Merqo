import { GRACE_DAYS, subscriptionPhase } from "@/lib/entitlements/lifecycle";
import type { SubscriptionRow } from "@/lib/entitlements/store";

/** A running plan can be paid for again this many days before it ends. */
export const RENEW_WINDOW_DAYS = 7;

const DAY_MS = 86_400_000;
const SGT_OFFSET_MS = 8 * 3_600_000;

/** Singapore midnight at the start of the day `ms` falls on there. */
function sgMidnight(ms: number): number {
  return Math.floor((ms + SGT_OFFSET_MS) / DAY_MS) * DAY_MS - SGT_OFFSET_MS;
}

export function sgDate(value: string | number): string {
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: "Asia/Singapore",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

/** Where a vendor stands on paying again for a plan. `none` means they hold no
 *  subscription to it, so an order is a first purchase. */
export type RenewalState =
  | { kind: "none" }
  | { kind: "contact" }
  | { kind: "early"; endMs: number; opensMs: number }
  | { kind: "due"; endMs: number }
  | { kind: "grace"; graceEndMs: number }
  | { kind: "ended"; endMs: number };

function samePlan(
  subs: SubscriptionRow[],
  planSlug: string,
): SubscriptionRow | undefined {
  return subs.find((s) => s.status === "active" && s.planSlug === planSlug);
}

export function renewalState(
  subs: SubscriptionRow[],
  planSlug: string,
  nowMs: number,
): RenewalState {
  const sub = samePlan(subs, planSlug);
  if (!sub) return { kind: "none" };
  const phase = subscriptionPhase(sub, nowMs);
  if (phase.kind === "paused" || sub.scheduledPlanSlug) {
    return { kind: "contact" };
  }
  const endMs = Date.parse(sub.currentPeriodEnd);
  if (phase.kind === "expired") return { kind: "ended", endMs };
  if (phase.kind === "grace") {
    return { kind: "grace", graceEndMs: endMs + GRACE_DAYS * DAY_MS };
  }
  // The vendor is told a date, so the window opens as that date begins.
  const opensMs = sgMidnight(endMs - RENEW_WINDOW_DAYS * DAY_MS);
  return nowMs < opensMs
    ? { kind: "early", endMs, opensMs }
    : { kind: "due", endMs };
}

export function earlyRenewalCopy(endMs: number, opensMs: number): string {
  return `Active until ${sgDate(endMs)}. You can renew from ${sgDate(opensMs)}.`;
}

/** When a period paid for now begins: at the end of the plan the vendor still
 *  holds, so paid days are never lost, otherwise straight away. */
export function renewalStart(
  subs: SubscriptionRow[],
  planSlug: string,
  now: Date,
): Date {
  const sub = samePlan(subs, planSlug);
  if (!sub || subscriptionPhase(sub, now.getTime()).kind === "expired") {
    return now;
  }
  return new Date(sub.currentPeriodEnd);
}
