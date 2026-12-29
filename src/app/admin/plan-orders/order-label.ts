import { formatMoney } from "@merqo/ui";
import { humanizeSlug } from "@/lib/humanize";

/**
 * Billing interval label for an order row, or null when none applies.
 * An Event Pass is a one-off, but `plan_orders.interval` still defaults to
 * 'month', so the stored value must not be shown for it.
 */
export function intervalLabel(
  planSlug: string,
  interval: string,
): "monthly" | "yearly" | null {
  if (planSlug === "event_pass") return null;
  return interval === "year" ? "yearly" : "monthly";
}

const PLAN_NAMES: Record<string, string> = { event_pass: "Event Pass" };

/** Readable plan name: known slugs by name, others upper-cased first letter. */
export function planLabel(planSlug: string): string {
  const named = PLAN_NAMES[planSlug];
  if (named) return named;
  return humanizeSlug(planSlug);
}

/** How a confirm dialog names one order. */
export function orderSummary(
  planSlug: string,
  interval: string,
  vendor: string,
  amountCents: number,
): string {
  const billing = intervalLabel(planSlug, interval);
  const plan = billing
    ? `${planLabel(planSlug)} (${billing})`
    : planLabel(planSlug);
  return `${plan} for ${vendor}, ${formatMoney(amountCents)}`;
}

/** Order status for display, e.g. "paid_claimed" -> "Paid claimed". */
export function statusLabel(status: string): string {
  return humanizeSlug(status);
}

/** A long grant reference trimmed to its first segment for a compact row. */
export function shortRef(ref: string): string {
  return ref.length > 10 ? `${ref.slice(0, 8)}…` : ref;
}
