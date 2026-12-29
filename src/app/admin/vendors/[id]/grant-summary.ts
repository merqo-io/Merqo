import { formatMoney } from "@merqo/ui";
import { formatDay } from "./format-day";

/** What the confirm dialog says a grant will do. The server decides the price,
 *  and may save a scheduled downgrade instead of the chosen plan, so only what
 *  the form knows is stated outright. */
export function grantSummary({
  email,
  plan,
  monthlyCents,
  interval,
  periodStart,
  founder,
  replaceCurrent,
  current,
}: {
  email: string;
  plan: string;
  monthlyCents: number;
  interval: "month" | "year";
  periodStart: string;
  founder: boolean;
  replaceCurrent: boolean;
  current: string[];
}): string {
  const listPrice =
    interval === "month"
      ? `${formatMoney(monthlyCents)} a month`
      : "the yearly list price, worked out when you confirm";
  const others = current.filter((label) => label !== plan);
  const stay = others.length === 1 ? "stays" : "stay";
  const held = current.includes(plan);
  return [
    `${email} gets ${plan}, billed ${interval === "month" ? "monthly" : "yearly"} from ${formatDay(periodStart)}.`,
    founder
      ? "Granted as a founder, at the founder price worked out when you confirm."
      : `Not a founder grant. Price: ${listPrice}.`,
    held && "The plan they already hold is updated in place.",
    others.length > 0 &&
      (replaceCurrent
        ? `It replaces ${others.join(", ")}.`
        : `${others.join(", ")} ${stay} active alongside it.`),
    held &&
      "If a plan change is scheduled for it, the scheduled plan and its price are saved instead, and other plans are closed.",
  ]
    .filter(Boolean)
    .join(" ");
}
