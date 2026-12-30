import { sgDayKey } from "@merqo/ui";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** One display format for every date on the vendor page, "17 Nov 2026".
 *  Takes a timestamp or a Singapore day key. */
export function formatDay(value: string | number): string {
  const key =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? value
      : sgDayKey(value);
  const [y, m, d] = key.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** An event pass's window, worded the same on its row and in its dialogs. */
export function passDates(
  startsAt: string | number,
  endsAt: string | number,
): string {
  return `${formatDay(startsAt)} to ${formatDay(endsAt)}`;
}
