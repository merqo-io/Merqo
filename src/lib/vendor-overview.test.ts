import { describe, it, expect } from "vitest";
import {
  buildHeadline,
  buildTodo,
  dayLabel,
  readSalesAnswers,
  totalFor,
} from "./vendor-overview";
import { vendorMetricsPayloadSchema } from "./vendor-metrics-schema";
import type { VendorMetricsResult } from "./vendor-metrics-client";
import {
  kitResult,
  paykitOverview,
  qkitOverview,
} from "../../test/lib/overview-fixtures";

const answers = (results: VendorMetricsResult[], active = ["qkit", "paykit"]) =>
  readSalesAnswers(active, new Map(results.map((r) => [r.slug, r])));

const both = (
  qkit = qkitOverview(),
  paykit = paykitOverview(),
): VendorMetricsResult[] => [
  kitResult("qkit", qkit),
  kitResult("paykit", paykit),
];

describe("totalFor", () => {
  it("adds both kits and takes off PayKit refunds, including those on QKit orders", () => {
    const paykit = paykitOverview({
      refunds: { today: 500, yesterday: 0, week: 1000 },
    });
    expect(totalFor(answers(both(undefined, paykit)), "today")).toEqual({
      cents: 41500,
      count: 31,
    });
  });

  it("never goes below zero", () => {
    const paykit = paykitOverview({
      refunds: { today: 999999, yesterday: 0, week: 0 },
    });
    expect(totalFor(answers(both(undefined, paykit)), "today")?.cents).toBe(0);
  });

  it("has no week when a sales kit sends none", () => {
    const qkit = qkitOverview({
      sales: { ...qkitOverview().sales, week: null },
    });
    expect(totalFor(answers(both(qkit)), "week")).toBeNull();
    expect(buildHeadline(answers(both(qkit)))).toMatchObject({
      detail: "Yesterday S$380.",
    });
  });
});

describe("buildHeadline", () => {
  it("omits the week when PayKit has no week of refunds", () => {
    const paykit = paykitOverview({
      refunds: { today: 0, yesterday: 0, week: null },
    });
    expect(buildHeadline(answers(both(undefined, paykit)))).toMatchObject({
      detail: "Yesterday S$380.",
    });
  });

  it("states today with yesterday and the week", () => {
    expect(buildHeadline(answers(both()))).toEqual({
      kind: "sales",
      title: "You made S$420 today from 31 sales",
      detail: "Yesterday S$380. Last 7 days S$2,140.",
    });
  });

  it("uses the singular, and two decimals only for cents", () => {
    const qkit = qkitOverview({
      sales: { ...qkitOverview().sales, today: { cents: 1250, count: 1 } },
    });
    expect(
      buildHeadline(answers([kitResult("qkit", qkit)], ["qkit"])),
    ).toMatchObject({ title: "You made S$12.50 today from 1 sale" });
  });

  it("says so when there are no sales today but there were before", () => {
    const qkit = qkitOverview({
      sales: { ...qkitOverview().sales, today: { cents: 0, count: 0 } },
    });
    expect(
      buildHeadline(answers([kitResult("qkit", qkit)], ["qkit"])),
    ).toMatchObject({ title: "No sales yet today" });
  });

  it.each([
    ["failed", { ok: false, slug: "paykit" } as VendorMetricsResult],
    ["sends no overview", kitResult("paykit", undefined)],
  ])("never shows a partial total as the whole when a kit %s", (_n, paykit) => {
    expect(
      buildHeadline(answers([kitResult("qkit", qkitOverview()), paykit])),
    ).toEqual({
      kind: "partial",
      title: "S$380 today from QKit",
      detail: "PayKit isn't answering, so its payments are missing here.",
    });
  });

  it.each([
    [
      0,
      "S$40 today from PayKit",
      "QKit isn't answering, so its sales are missing here.",
    ],
    [
      10000,
      "QKit isn't answering right now.",
      "Today's total needs its sales.",
    ],
  ])(
    "with QKit missing and %i cents of PayKit refunds, says %s",
    (refunded, title, detail) => {
      const paykit = paykitOverview({
        refunds: { today: refunded, yesterday: 0, week: refunded },
      });
      expect(buildHeadline(answers([kitResult("paykit", paykit)]))).toEqual({
        kind: "partial",
        title,
        detail,
      });
    },
  );

  it("shows one plain line when neither answers", () => {
    expect(buildHeadline(answers([]))).toEqual({
      kind: "down",
      title: "QKit and PayKit aren't answering right now.",
    });
  });

  it("shows nothing for a vendor with no active sales kit", () => {
    expect(buildHeadline(answers([], ["stockkit"]))).toEqual({ kind: "none" });
  });

  it("shows setup steps only when every kit says there are no sales", () => {
    const qkit = qkitOverview({
      has_sales: false,
      setup: { has_booth: true, has_menu: true, booth_open: false },
    });
    const paykit = paykitOverview({
      has_sales: false,
      setup: { payments_ready: false },
    });
    const headline = buildHeadline(answers(both(qkit, paykit)));
    expect(headline).toMatchObject({
      kind: "setup",
      detail: "2 of 4 steps done.",
    });
    expect(buildHeadline(answers(both(qkit))).kind).toBe("sales");
  });

  it("lists only the steps of the kits the vendor has", () => {
    const paykit = paykitOverview({ has_sales: false });
    const headline = buildHeadline(
      answers([kitResult("paykit", paykit)], ["paykit"]),
    );
    expect(headline.kind === "setup" && headline.steps).toHaveLength(1);
  });
});

describe("buildTodo", () => {
  const paykitRef = {
    slug: "paykit",
    name: "PayKit",
    href: "https://paykit.merqo.io",
  };
  const stockRef = {
    slug: "stockkit",
    name: "StockKit",
    href: "https://stockkit.merqo.io",
  };
  const rows = (todo: Parameters<typeof paykitOverview>[0] = {}, low = "4") =>
    buildTodo({
      answers: { paykit: paykitOverview(todo) },
      results: new Map([
        [
          "stockkit",
          kitResult("stockkit", undefined, [
            { key: "low_or_out", label: "Low", value: low },
          ]),
        ],
      ]),
      active: [paykitRef, stockRef],
      pending: [],
      needsSetup: [],
      today: "2026-12-25",
    });

  it("orders the rows and links each to its page in the kit", () => {
    expect(rows().map((r) => [r.title, r.detail, r.base + r.path])).toEqual([
      [
        "3 payments to confirm",
        "S$36 in PayKit",
        "https://paykit.merqo.io/dashboard/transactions?status=claimed",
      ],
      [
        "1 new inquiry",
        "For Sat 23 Jan, in PayKit",
        "https://paykit.merqo.io/dashboard/bookings",
      ],
      [
        "S$200 balance due Thu 31 Dec",
        "Booking on Sat 2 Jan, in PayKit",
        "https://paykit.merqo.io/dashboard/bookings/b1",
      ],
      [
        "4 items low on stock",
        "In StockKit",
        "https://stockkit.merqo.io/dashboard/products",
      ],
    ]);
  });

  it("totals several balances and says an overdue one was due", () => {
    const todo = paykitOverview().todo;
    const [, , many] = rows({
      todo: {
        ...todo,
        balances_due: { ...todo.balances_due, count: 2, cents: 65000 },
      },
    });
    expect(many.title).toBe("2 balances due, S$650");
    const [, , late] = rows({
      todo: {
        ...todo,
        balances_due: {
          ...todo.balances_due,
          next: { ...todo.balances_due.next!, due_date: "2026-12-24" },
        },
      },
    });
    expect(late.title).toBe("S$200 balance was due Thu 24 Dec");
  });

  it("lists a requested kit with no link", () => {
    const [row] = buildTodo({
      answers: {},
      results: new Map(),
      active: [],
      pending: [stockRef],
      needsSetup: [],
      today: "2026-12-25",
    });
    expect(row).toMatchObject({
      title: "StockKit",
      detail: "Requested, we'll email you when it opens.",
      base: null,
    });
  });

  it.each(["0", "", "1.5", "lots"])("ignores a low stock value of %s", (v) => {
    expect(rows({}, v).some((r) => r.key === "stock")).toBe(false);
  });
});

describe("dayLabel", () => {
  it("formats the calendar day without a timezone shift", () => {
    expect(dayLabel("2027-01-02")).toBe("Sat 2 Jan");
  });
});

describe("overview schema", () => {
  const payload = (overview: unknown) =>
    vendorMetricsPayloadSchema.parse({
      product: "paykit",
      generated_at: "2026-12-25T00:00:00.000Z",
      metrics: [{ key: "k", label: "l", value: "1" }],
      overview,
    });

  it("keeps both kits' shapes", () => {
    expect(payload(paykitOverview()).overview).toEqual(paykitOverview());
    expect(payload(qkitOverview()).overview).toEqual(qkitOverview());
  });

  it("drops only a malformed overview, keeping the metrics", () => {
    const parsed = payload({ sales: "nope" });
    expect(parsed.overview).toBeUndefined();
    expect(parsed.metrics).toHaveLength(1);
    expect(payload(undefined).overview).toBeUndefined();
  });
});
