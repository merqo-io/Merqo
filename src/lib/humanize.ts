/** "paid_claimed" -> "Paid claimed". */
export function humanizeSlug(value: string): string {
  const text = value.replace(/_/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
