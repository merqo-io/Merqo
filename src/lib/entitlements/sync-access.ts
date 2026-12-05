/** A push-only kit counts as the vendor's only when the sync row actually
 *  granted access: a free tier or a skipped push means no entitlement. */
export function syncRowGrantsAccess(row: {
  tier: string | null;
  lastStatus: "ok" | "failed" | "skipped";
}): boolean {
  return (
    row.lastStatus !== "skipped" && row.tier !== null && row.tier !== "free"
  );
}
