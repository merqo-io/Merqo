import { formatMoney, formatShortDate } from "@merqo/ui";
import type { VendorMetricsResult } from "@/lib/vendor-metrics-client";
import type { PaykitOverview, QkitOverview } from "@/lib/vendor-metrics-schema";

const SALES_KITS = ["qkit", "paykit"] as const;
type SalesKit = (typeof SALES_KITS)[number];

const NAMES: Record<SalesKit, string> = { qkit: "QKit", paykit: "PayKit" };

export type Answers = {
  qkit?: QkitOverview;
  paykit?: PaykitOverview;
};

export type SalesAnswers = Answers & {
  /** Active sales kits that failed or sent no usable overview. */
  missing: SalesKit[];
  answered: SalesKit[];
};

export function readSalesAnswers(
  activeSlugs: string[],
  results: ReadonlyMap<string, VendorMetricsResult>,
): SalesAnswers {
  const out: SalesAnswers = { missing: [], answered: [] };
  for (const slug of SALES_KITS) {
    if (!activeSlugs.includes(slug)) continue;
    const result = results.get(slug);
    const overview = result?.ok ? result.data.overview : undefined;
    if (slug === "paykit" && overview && "todo" in overview) {
      out.paykit = overview;
    } else if (slug === "qkit" && overview && !("todo" in overview)) {
      out.qkit = overview;
    } else {
      out.missing.push(slug);
      continue;
    }
    out.answered.push(slug);
  }
  return out;
}

export type Total = { cents: number; count: number };

/** QKit sales plus PayKit sales less PayKit refunds, which include QKit's. */
export function totalFor(
  answers: Answers,
  period: "today" | "yesterday" | "week",
): Total | null {
  const parts = [answers.qkit, answers.paykit].filter((o) => o !== undefined);
  if (parts.length === 0) return null;
  let cents = 0;
  let count = 0;
  for (const o of parts) {
    const sales = o.sales[period];
    if (!sales) return null;
    cents += sales.cents;
    count += sales.count;
  }
  if (answers.paykit) {
    const refunds = answers.paykit.refunds[period];
    if (refunds === null) return null;
    cents -= refunds;
  }
  return { cents: Math.max(0, cents), count };
}

export const money = (cents: number) =>
  formatMoney(cents, { trimWholeDollars: true });

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Sat 2 Jan" for a "YYYY-MM-DD" Singapore day, with no timezone shift. */
export function dayLabel(key: string): string {
  const weekday = WEEKDAYS[new Date(`${key}T00:00:00Z`).getUTCDay()];
  return `${weekday} ${formatShortDate(key)}`;
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

export type SetupStep = {
  label: string;
  done: boolean;
  kit: SalesKit;
  path: string;
};

export type Headline =
  | { kind: "none" }
  | { kind: "down"; title: string }
  | { kind: "partial"; title: string; detail: string }
  | { kind: "setup"; title: string; detail: string; steps: SetupStep[] }
  | { kind: "sales"; title: string; detail: string };

function setupSteps({ qkit, paykit }: Answers): SetupStep[] {
  const steps: SetupStep[] = [];
  if (qkit) {
    steps.push(
      {
        label: "Create your booth",
        done: qkit.setup.has_booth,
        kit: "qkit",
        path: qkit.setup.has_booth
          ? "/dashboard/booths"
          : "/dashboard/booths/new",
      },
      {
        label: "Add your menu",
        done: qkit.setup.has_menu,
        kit: "qkit",
        path: "/dashboard/booths",
      },
    );
  }
  if (paykit) {
    steps.push({
      label: "Add how you get paid",
      done: paykit.setup.payments_ready,
      kit: "paykit",
      path: "/dashboard/config",
    });
  }
  if (qkit) {
    steps.push({
      label: "Open your booth",
      done: qkit.setup.booth_open,
      kit: "qkit",
      path: "/dashboard/booths",
    });
  }
  return steps;
}

export function buildHeadline(answers: SalesAnswers): Headline {
  const { missing, answered } = answers;
  if (missing.length === 0 && answered.length === 0) return { kind: "none" };
  if (answered.length === 0) {
    const names = missing.map((s) => NAMES[s]).join(" and ");
    const verb = missing.length === 1 ? "isn't" : "aren't";
    return { kind: "down", title: `${names} ${verb} answering right now.` };
  }

  const today = totalFor(answers, "today")!;
  if (missing.length > 0) {
    // PayKit refunds cover QKit orders, so without QKit's sales they read low.
    if (answers.paykit && answers.paykit.refunds.today > 0) {
      return {
        kind: "partial",
        title: "QKit isn't answering right now.",
        detail: "Today's total needs its sales.",
      };
    }
    const gone = missing[0];
    const what = gone === "paykit" ? "payments" : "sales";
    return {
      kind: "partial",
      title: `${money(today.cents)} today from ${NAMES[answered[0]]}`,
      detail: `${NAMES[gone]} isn't answering, so its ${what} are missing here.`,
    };
  }

  if (answered.every((s) => !answers[s]!.has_sales)) {
    const steps = setupSteps(answers);
    const done = steps.filter((s) => s.done).length;
    return {
      kind: "setup",
      title: "Get ready for your first sale",
      detail: `${done} of ${steps.length} steps done.`,
      steps,
    };
  }

  const yesterday = totalFor(answers, "yesterday")!;
  const week = totalFor(answers, "week");
  const detail = [
    `Yesterday ${money(yesterday.cents)}.`,
    ...(week ? [`Last 7 days ${money(week.cents)}.`] : []),
  ].join(" ");
  return {
    kind: "sales",
    title:
      today.count === 0
        ? "No sales yet today"
        : `You made ${money(today.cents)} today from ${plural(today.count, "sale")}`,
    detail,
  };
}

export type OverviewRow = {
  key: string;
  title: string;
  detail: string;
  /** The kit's base URL, the same one its card opens. */
  base: string | null;
  path: string;
  action?: string;
};

export type KitRef = { slug: string; name: string; href: string | null };

type Todo = PaykitOverview["todo"];

function balanceRow(
  due: Todo["balances_due"],
  base: string | null,
  today: string,
): OverviewRow {
  const { next } = due;
  const overdue = next !== null && next.due_date < today;
  if (due.count === 1 && next) {
    const state = overdue ? "was due" : "due";
    return {
      key: "balance",
      title: `${money(next.cents)} balance ${state} ${dayLabel(next.due_date)}`,
      detail: `Booking on ${dayLabel(next.event_date)}, in PayKit`,
      base,
      path: `/dashboard/bookings/${encodeURIComponent(next.booking_id)}`,
    };
  }
  let detail = "In PayKit";
  if (next) {
    const lead = overdue ? "First was due" : "Next due";
    detail = `${lead} ${dayLabel(next.due_date)}, in PayKit`;
  }
  return {
    key: "balance",
    title: `${plural(due.count, "balance")} due, ${money(due.cents)}`,
    detail,
    base,
    path: "/dashboard/bookings",
  };
}

function paykitRows(
  todo: Todo,
  base: string | null,
  today: string,
): OverviewRow[] {
  const rows: OverviewRow[] = [];
  const { waiting, new_inquiries: inquiries, balances_due: due } = todo;
  if (waiting.count > 0) {
    rows.push({
      key: "waiting",
      title: `${plural(waiting.count, "payment")} to confirm`,
      detail: `${money(waiting.cents)} in PayKit`,
      base,
      path: "/dashboard/transactions?status=claimed",
    });
  }
  if (inquiries.count > 0) {
    rows.push({
      key: "inquiries",
      title: plural(inquiries.count, "new inquiry", "new inquiries"),
      detail: inquiries.event_date
        ? `For ${dayLabel(inquiries.event_date)}, in PayKit`
        : "In PayKit",
      base,
      path: "/dashboard/bookings",
    });
  }
  if (due.count > 0) rows.push(balanceRow(due, base, today));
  return rows;
}

function stockRows(
  result: VendorMetricsResult | undefined,
  base: string | null,
): OverviewRow[] {
  if (!result?.ok) return [];
  const value = result.data.metrics.find((m) => m.key === "low_or_out")?.value;
  if (!value || !/^[1-9]\d*$/.test(value)) return [];
  return [
    {
      key: "stock",
      title: `${plural(Number(value), "item")} low on stock`,
      detail: "In StockKit",
      base,
      path: "/dashboard/products",
    },
  ];
}

export function buildTodo({
  answers,
  results,
  active,
  pending,
  needsSetup,
  today,
}: {
  answers: Answers;
  results: ReadonlyMap<string, VendorMetricsResult>;
  active: KitRef[];
  pending: KitRef[];
  needsSetup: KitRef[];
  /** Singapore "YYYY-MM-DD". */
  today: string;
}): OverviewRow[] {
  const baseOf = (slug: string) =>
    active.find((t) => t.slug === slug)?.href ?? null;
  const stock = active.some((t) => t.slug === "stockkit")
    ? results.get("stockkit")
    : undefined;
  return [
    ...(answers.paykit
      ? paykitRows(answers.paykit.todo, baseOf("paykit"), today)
      : []),
    ...stockRows(stock, baseOf("stockkit")),
    ...pending.map((t) => ({
      key: `pending-${t.slug}`,
      title: t.name,
      detail: "Requested, we'll email you when it opens.",
      base: null,
      path: "",
    })),
    ...needsSetup.map((t) => ({
      key: `setup-${t.slug}`,
      title: t.name,
      detail: "One step left to activate.",
      base: t.href,
      path: "/dashboard/config",
      action: "Finish setup",
    })),
  ];
}

export function buildComingUp(
  answers: Answers,
  base: string | null,
): OverviewRow[] {
  return (answers.paykit?.coming_up ?? []).map((b) => ({
    key: b.booking_id,
    title: dayLabel(b.event_date),
    detail:
      b.balance_cents > 0
        ? `${money(b.balance_cents)} still due`
        : "Paid in full",
    base,
    path: `/dashboard/bookings/${encodeURIComponent(b.booking_id)}`,
  }));
}
