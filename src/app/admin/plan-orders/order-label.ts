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
