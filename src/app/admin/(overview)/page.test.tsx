// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const {
  requireMerqoTeamMock,
  listLiveProductsMock,
  listPushOnlyProductsMock,
  listVendorGrantsMock,
  listOpenSupportMessagesMock,
  fetchProductMetricsMock,
  getTenantHealthMock,
  vendorIdsByEmailMock,
  listClaimedOrdersMock,
  vendorEmailMock,
} = vi.hoisted(() => ({
  requireMerqoTeamMock: vi.fn(),
  listLiveProductsMock: vi.fn(),
  listPushOnlyProductsMock: vi.fn(),
  listVendorGrantsMock: vi.fn(),
  listOpenSupportMessagesMock: vi.fn(),
  fetchProductMetricsMock: vi.fn(),
  getTenantHealthMock: vi.fn(),
  vendorIdsByEmailMock: vi.fn(),
  listClaimedOrdersMock: vi.fn(),
  vendorEmailMock: vi.fn(),
}));
vi.mock("@/lib/plan-orders/claim-store", () => ({
  listClaimedOrders: listClaimedOrdersMock,
}));
vi.mock("@/lib/plan-orders/store", () => ({
  vendorEmail: vendorEmailMock,
}));

vi.mock("@/lib/team", () => ({ requireMerqoTeam: requireMerqoTeamMock }));
vi.mock("@/lib/products", () => ({
  listLiveProducts: listLiveProductsMock,
  listPushOnlyProducts: listPushOnlyProductsMock,
}));
vi.mock("@/lib/admin", () => ({
  listVendorGrants: listVendorGrantsMock,
  vendorIdsByEmail: vendorIdsByEmailMock,
}));
vi.mock("@/lib/support", () => ({
  listOpenSupportMessages: listOpenSupportMessagesMock,
}));
vi.mock("@/lib/metrics-client", () => ({
  fetchProductMetrics: fetchProductMetricsMock,
}));
vi.mock("@/lib/tenant-health", () => ({
  getTenantHealth: getTenantHealthMock,
}));
vi.mock("../actions", () => ({ resolveSupportMessageAction: vi.fn() }));

import AdminOverviewPage, { metadata } from "./page";

const PRODUCT = { slug: "qkit", name: "Queue Kit" };
const PRINTKIT = { slug: "printkit", name: "PrintKit" };
const CONNECTED_PRINTKIT = {
  ...PRINTKIT,
  metrics_url: "https://print.example/api/merqo/metrics",
};
const LOOP = { slug: "loopkit", name: "Loop Kit" };
const DOWN = {
  ok: false,
  product: "qkit",
  durationMs: 1,
  reason: "unreachable",
};

function reporting(over: Record<string, number> = {}) {
  return {
    ok: true,
    product: "qkit",
    durationMs: 25,
    data: {
      generated_at: new Date().toISOString(),
      revenue_cents_all: 25000,
      revenue_cents_30d: 15000,
      gmv_cents_30d: 30000,
      active_vendors: 4,
      orders_7d: 6,
      orders_prev_7d: 3,
      signups_7d: 2,
      pro_vendors: 2,
      total_vendors: 5,
      pending_upgrade_requests: 0,
      ...over,
    },
  };
}

function kit(slug: string, status: string) {
  return { slug, name: slug === "qkit" ? "Queue Kit" : slug, status };
}

function flagged(email: string, perKit: object[]) {
  return { email, worst: "attention", perKit };
}

function message(i: number) {
  return {
    id: `m${i}`,
    email: `help${i}@x.sg`,
    kit_slug: null,
    category: "billing",
    body: `message ${i}`,
    created_at: "2026-01-01T00:00:00Z",
  };
}

const cell = (label: string) =>
  within(screen.getByRole("list", { name: "Key numbers" }))
    .getByText(label)
    .closest("li")!;

const show = async () => render(await AdminOverviewPage());

beforeEach(() => {
  vi.clearAllMocks();
  requireMerqoTeamMock.mockResolvedValue({ user: { id: "u1" } });
  listLiveProductsMock.mockResolvedValue([PRODUCT]);
  listPushOnlyProductsMock.mockResolvedValue([]);
  listVendorGrantsMock.mockResolvedValue([]);
  listOpenSupportMessagesMock.mockResolvedValue([]);
  fetchProductMetricsMock.mockResolvedValue(reporting());
  getTenantHealthMock.mockResolvedValue([]);
  vendorIdsByEmailMock.mockResolvedValue({});
  listClaimedOrdersMock.mockResolvedValue([]);
  vendorEmailMock.mockResolvedValue("payer@x.sg");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("needs attention", () => {
  it("says why each flagged vendor needs a look and links to its page", async () => {
    vendorIdsByEmailMock.mockResolvedValue({ "a@x.sg": "vendor-a" });
    listVendorGrantsMock.mockResolvedValue([
      { email: "a@x.sg", kits: [kit("qkit", "active")] },
    ]);
    getTenantHealthMock.mockResolvedValue([
      flagged("a@x.sg", [
        { slug: "qkit", status: "attention", incidentCount: 1 },
        { slug: "loopkit", status: "stuck", incidentCount: 0 },
      ]),
      flagged("b@x.sg", [
        { slug: "qkit", status: "healthy", incidentCount: 3 },
      ]),
      { email: "c@x.sg", worst: "unknown", perKit: [] },
    ]);

    await show();

    expect(getTenantHealthMock).toHaveBeenCalledWith(
      [PRODUCT],
      [{ email: "a@x.sg", kits: ["qkit"] }],
    );
    expect(screen.getByRole("link", { name: "a@x.sg" })).toHaveAttribute(
      "href",
      "/admin/vendors/vendor-a",
    );
    // b@x.sg has no account, so there is no page to link to.
    expect(screen.getByText("b@x.sg")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "b@x.sg" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("1 incident in Queue Kit. Stuck in loopkit."),
    ).toBeInTheDocument();
    expect(screen.getByText("3 incidents in Queue Kit.")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "c@x.sg" }),
    ).not.toBeInTheDocument();
  });

  it("lists a waitlisted vendor once with every kit waited for", async () => {
    listVendorGrantsMock.mockResolvedValue([
      {
        email: "w@x.sg",
        kits: [kit("qkit", "waitlist"), kit("loopkit", "waitlist")],
      },
    ]);

    vendorIdsByEmailMock.mockResolvedValue({ "w@x.sg": "vendor-w" });

    await show();

    expect(screen.getByRole("link", { name: "w@x.sg" })).toHaveAttribute(
      "href",
      "/admin/vendors/vendor-w",
    );
    expect(
      screen.getByText("Waitlisted for Queue Kit, loopkit."),
    ).toBeInTheDocument();
  });

  it("shows a waitlisted vendor with no account as plain text", async () => {
    listVendorGrantsMock.mockResolvedValue([
      { email: "w@x.sg", kits: [kit("qkit", "waitlist")] },
    ]);

    await show();

    expect(screen.getByText("w@x.sg")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "w@x.sg" }),
    ).not.toBeInTheDocument();
  });

  it("looks every listed address up in one call", async () => {
    listVendorGrantsMock.mockResolvedValue([
      { email: "w@x.sg", kits: [kit("qkit", "waitlist")] },
    ]);
    getTenantHealthMock.mockResolvedValue([
      flagged("a@x.sg", [
        { slug: "qkit", status: "attention", incidentCount: 1 },
      ]),
    ]);
    listOpenSupportMessagesMock.mockResolvedValue([
      message(1),
      { ...message(2), email: null },
    ]);

    await show();

    expect(vendorIdsByEmailMock.mock.calls).toEqual([
      [["a@x.sg", "w@x.sg", "help1@x.sg"]],
    ]);
  });

  it("keeps the rows as plain text when the id lookup fails", async () => {
    listVendorGrantsMock.mockResolvedValue([
      { email: "w@x.sg", kits: [kit("qkit", "waitlist")] },
    ]);
    vendorIdsByEmailMock.mockRejectedValue(new Error("boom"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await show();

    expect(screen.getByText("w@x.sg")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "w@x.sg" }),
    ).not.toBeInTheDocument();
    expect(log).toHaveBeenCalledWith(
      "admin overview: vendor id lookup failed",
      "boom",
    );
  });

  it("shows open support messages with a resolve button", async () => {
    listVendorGrantsMock.mockResolvedValue([
      { email: "help1@x.sg", kits: [kit("qkit", "active")] },
    ]);
    listOpenSupportMessagesMock.mockResolvedValue([message(1)]);

    vendorIdsByEmailMock.mockResolvedValue({ "help1@x.sg": "vendor-h" });

    await show();

    expect(screen.getByRole("link", { name: "help1@x.sg" })).toHaveAttribute(
      "href",
      "/admin/vendors/vendor-h",
    );
    expect(screen.getByText(/billing, message 1/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resolve" })).toBeInTheDocument();
  });

  it.each([
    [1, "1 upgrade request waiting."],
    [2, "2 upgrade requests waiting."],
  ])("links %i upgrade request(s) to Requests", async (n, text) => {
    fetchProductMetricsMock.mockResolvedValue(
      reporting({ pending_upgrade_requests: n }),
    );

    await show();

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Queue Kit upgrades" }),
    ).toHaveAttribute("href", "/admin/requests");
  });

  it("keeps every support message reachable past the first five", async () => {
    listOpenSupportMessagesMock.mockResolvedValue(
      Array.from({ length: 12 }, (_, i) => message(i + 1)),
    );

    await show();

    expect(
      screen.getByRole("link", { name: "7 more support messages" }),
    ).toHaveAttribute("href", "#support");
    expect(
      screen.getByRole("heading", { name: "More support messages" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/billing, message 10$/)).toBeInTheDocument();
    expect(screen.queryByText(/billing, message 11$/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /next/i })).toBeInTheDocument();
  });

  it("links the rest of a long waitlist and flagged list to their full lists", async () => {
    listVendorGrantsMock.mockResolvedValue(
      Array.from({ length: 6 }, (_, i) => ({
        email: `w${i}@x.sg`,
        kits: [kit("qkit", "waitlist")],
      })),
    );
    getTenantHealthMock.mockResolvedValue(
      Array.from({ length: 7 }, (_, i) => flagged(`f${i}@x.sg`, [])),
    );

    await show();

    expect(
      screen.getByRole("link", { name: "1 more waitlisted vendor" }),
    ).toHaveAttribute("href", "/admin/vendors");
    expect(
      screen.getByRole("link", {
        name: "2 more vendors with incidents or stuck work",
      }),
    ).toHaveAttribute("href", "/admin/products");
  });

  it("says so when nothing needs attention", async () => {
    await show();
    expect(screen.getByText("Nothing needs attention.")).toBeInTheDocument();
  });

  it.each([
    ["grants", listVendorGrantsMock],
    ["support messages", listOpenSupportMessagesMock],
    ["products", listLiveProductsMock],
    ["tenant health", getTenantHealthMock],
  ])("shows the failed state when %s cannot be read", async (_, mock) => {
    mock.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await show();

    expect(
      screen.getByText("Could not load what needs attention."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Nothing needs attention."),
    ).not.toBeInTheDocument();
  });
});

describe("attention never gives a false all-clear", () => {
  const notAllClear = () =>
    expect(
      screen.queryByText("Nothing needs attention."),
    ).not.toBeInTheDocument();

  it("names each kit whose upgrade requests could not be read", async () => {
    listLiveProductsMock.mockResolvedValue([
      PRODUCT,
      { slug: "loopkit", name: "LoopKit" },
    ]);
    fetchProductMetricsMock.mockImplementation(async (p: { slug: string }) =>
      p.slug === "qkit" ? reporting() : DOWN,
    );

    await show();

    expect(
      screen.getByRole("link", {
        name: "LoopKit: upgrade requests could not be loaded",
      }),
    ).toHaveAttribute("href", "/admin/requests");
    expect(
      screen.queryByText(/Queue Kit: upgrade requests/),
    ).not.toBeInTheDocument();
    notAllClear();
  });

  it("names every kit when all are down", async () => {
    listLiveProductsMock.mockResolvedValue([
      PRODUCT,
      { slug: "loopkit", name: "LoopKit" },
    ]);
    fetchProductMetricsMock.mockResolvedValue(DOWN);

    await show();

    expect(
      screen.getAllByRole("link", {
        name: /upgrade requests could not be loaded$/,
      }),
    ).toHaveLength(2);
    notAllClear();
  });

  it.each([
    [1, "Could not check 1 vendor"],
    [2, "Could not check 2 vendors"],
  ])("says %i vendor(s) could not be checked", async (n, name) => {
    getTenantHealthMock.mockResolvedValue(
      Array.from({ length: n }, (_, i) => ({
        email: `u${i}@x.sg`,
        worst: "unknown",
        perKit: [],
      })),
    );

    await show();

    expect(screen.getByRole("link", { name })).toHaveAttribute(
      "href",
      "/admin/products",
    );
    notAllClear();
  });

  it.each([
    ["in the attention list", false],
    ["in the list shown when attention cannot load", true],
  ])("calls a sender with no resolved email Unknown %s", async (_, failed) => {
    if (failed) listVendorGrantsMock.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    listOpenSupportMessagesMock.mockResolvedValue([
      { ...message(1), email: null },
    ]);

    await show();

    expect(screen.getByText("Unknown")).toBeInTheDocument();
  });

  it("does not link a support sender who has no account", async () => {
    listOpenSupportMessagesMock.mockResolvedValue([message(1)]);

    await show();

    expect(screen.getByText("help1@x.sg")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "help1@x.sg" }),
    ).not.toBeInTheDocument();
  });

  it("links a sender with an account whatever the email's case", async () => {
    listOpenSupportMessagesMock.mockResolvedValue([
      { ...message(1), email: "Help1@X.sg" },
    ]);
    vendorIdsByEmailMock.mockResolvedValue({ "help1@x.sg": "vendor-h" });

    await show();

    expect(screen.getByRole("link", { name: "Help1@X.sg" })).toHaveAttribute(
      "href",
      "/admin/vendors/vendor-h",
    );
  });

  it("keeps every support message resolvable when attention cannot load", async () => {
    listVendorGrantsMock.mockRejectedValue(new Error("boom"));
    listOpenSupportMessagesMock.mockResolvedValue([message(1), message(2)]);
    vi.spyOn(console, "error").mockImplementation(() => {});

    await show();

    expect(
      screen.getByRole("heading", { name: "Open support messages" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Resolve" })).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: "help1@x.sg" }),
    ).not.toBeInTheDocument();
  });
});

describe("push-only registry", () => {
  it("logs a failed read and says some kits are missing", async () => {
    listPushOnlyProductsMock.mockRejectedValue(new Error("boom"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await show();

    expect(
      screen.getByText("Some kits could not be loaded."),
    ).toBeInTheDocument();
    expect(log).toHaveBeenCalledWith(
      "admin overview: push-only registry read failed",
      "boom",
    );
    expect(
      screen.getByRole("heading", { name: "Queue Kit" }),
    ).toBeInTheDocument();
  });

  it("says nothing when the read works", async () => {
    await show();
    expect(
      screen.queryByText("Some kits could not be loaded."),
    ).not.toBeInTheDocument();
  });
});

describe("key numbers", () => {
  it.each([
    ["Revenue", "S$250.00", "All time"],
    ["GMV, 30 days", "S$300.00", "Last 30 days"],
    ["Active vendors", "4", "Now, summed across kits"],
    ["Orders, 7 days", "6", "Up 100% on the 7 days before"],
  ])("shows %s with its value and period", async (label, value, detail) => {
    await show();
    expect(within(cell(label)).getByText(value)).toBeInTheDocument();
    expect(within(cell(label)).getByText(detail)).toBeInTheDocument();
  });

  it.each([
    [3, 6, "Down 50% on the 7 days before"],
    [6, 6, "Same as the 7 days before"],
    [6, 0, "No orders in the 7 days before"],
  ])("words the trend from %i and %i", async (now, prev, text) => {
    fetchProductMetricsMock.mockResolvedValue(
      reporting({ orders_7d: now, orders_prev_7d: prev }),
    );
    await show();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("is unavailable, never zero, when every product is down", async () => {
    fetchProductMetricsMock.mockResolvedValue(DOWN);

    await show();

    expect(
      screen.getByText("Could not load the key numbers."),
    ).toBeInTheDocument();
    expect(screen.queryByText("S$0.00")).not.toBeInTheDocument();
    expect(screen.getByText("Using").parentElement).toHaveTextContent(
      "Unavailable",
    );
  });

  it("is unavailable when the product registry cannot be read", async () => {
    listLiveProductsMock.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await show();

    expect(
      screen.getByText("Could not load the key numbers."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Could not load the products."),
    ).toBeInTheDocument();
  });
});

describe("onboarding shortcuts", () => {
  it("shows the three counts, linking the two that the vendor list holds", async () => {
    listVendorGrantsMock.mockResolvedValue([
      {
        email: "a@x.sg",
        kits: [kit("qkit", "active"), kit("loopkit", "waitlist")],
      },
    ]);

    await show();

    expect(screen.getByRole("link", { name: "Waitlisted 1" })).toHaveAttribute(
      "href",
      "/admin/vendors",
    );
    expect(screen.getByRole("link", { name: "Granted 1" })).toBeInTheDocument();
    expect(screen.getByText("Using").parentElement).toHaveTextContent("4");
    expect(
      screen.queryByRole("link", { name: /^Using/ }),
    ).not.toBeInTheDocument();
  });

  it("shows unavailable, not zero, when grants cannot be read", async () => {
    listVendorGrantsMock.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await show();

    expect(screen.getByText("Waitlisted").parentElement).toHaveTextContent(
      "Unavailable",
    );
    expect(getTenantHealthMock).not.toHaveBeenCalled();
  });
});

describe("products", () => {
  it("renders the header and an empty products state", async () => {
    listLiveProductsMock.mockResolvedValue([]);

    await show();

    expect(
      screen.getByRole("heading", { name: "Overview" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("How every kit and vendor is doing right now."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "No products yet. Kits show up here once they are added.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Key numbers" }),
    ).not.toBeInTheDocument();
    expect(metadata.title).toBe("Overview");
  });

  it("finishes the metrics fetches before tenant health starts", async () => {
    const order: string[] = [];
    fetchProductMetricsMock.mockImplementation(async () => {
      await Promise.resolve();
      order.push("metrics");
      return DOWN;
    });
    getTenantHealthMock.mockImplementation(async () => {
      order.push("tenant");
      return [];
    });

    await show();

    expect(order).toEqual(["metrics", "tenant"]);
  });

  it.each([
    [3, "xl:basis-[calc(33.333%-0.667rem)]"],
    [4, "xl:basis-[calc(50%-0.5rem)]"],
    [5, "xl:basis-[calc(33.333%-0.667rem)]"],
    [7, "xl:basis-[calc(25%-0.75rem)]"],
  ])("sizes %i tiles so none is left alone on a row", async (n, basis) => {
    listLiveProductsMock.mockResolvedValue(
      Array.from({ length: n }, (_, i) => ({
        slug: `k${i}`,
        name: `Kit ${i}`,
      })),
    );

    await show();

    expect(
      screen.getByRole("heading", { name: "Kit 0" }).closest("li"),
    ).toHaveClass(basis);
  });

  it("does not read anything when authorization fails", async () => {
    requireMerqoTeamMock.mockRejectedValue(new Error("nope"));
    await expect(AdminOverviewPage()).rejects.toThrow("nope");
    expect(listLiveProductsMock).not.toHaveBeenCalled();
  });
});

describe("status banner", () => {
  const slow = () => ({ ...reporting(), durationMs: 5000 });
  const tile = (name: string) =>
    within(screen.getByRole("heading", { name }).closest("li")!);
  const metricsBySlug = (bySlug: Record<string, unknown>) =>
    fetchProductMetricsMock.mockImplementation(
      async (p: { slug: string }) => bySlug[p.slug] ?? reporting(),
    );

  it("says all products are reporting when every one is", async () => {
    listLiveProductsMock.mockResolvedValue([PRODUCT, LOOP]);
    await show();
    expect(screen.getByText("All 2 products reporting")).toBeInTheDocument();
  });

  it("does not say all for a single product", async () => {
    await show();
    expect(screen.getByText("1 product reporting")).toBeInTheDocument();
  });

  it("marks a push-only kit without a metrics URL as not connected, not down", async () => {
    listLiveProductsMock.mockResolvedValue([PRODUCT, LOOP]);
    listPushOnlyProductsMock.mockResolvedValue([PRINTKIT]);

    await show();

    expect(
      screen.getByText(
        "All 2 connected products reporting. PrintKit does not send metrics.",
      ),
    ).toBeInTheDocument();
    expect(tile("PrintKit").getByText("Not connected")).toBeInTheDocument();
    expect(
      tile("PrintKit").getByText("This kit does not send metrics to the hub."),
    ).toBeInTheDocument();
    expect(tile("PrintKit").queryByText("Unavailable")).not.toBeInTheDocument();
    expect(fetchProductMetricsMock).not.toHaveBeenCalledWith(PRINTKIT);
  });

  it("names several kits that do not send metrics, beside one connected product", async () => {
    listPushOnlyProductsMock.mockResolvedValue([
      PRINTKIT,
      { slug: "labelkit", name: "Label Kit" },
    ]);

    await show();

    expect(
      screen.getByText(
        "1 connected product reporting. PrintKit and Label Kit do not send metrics.",
      ),
    ).toBeInTheDocument();
  });

  it.each(["unreachable", "auth", "bad_shape"])(
    "names a connected push-only kit whose fetch failed with %s",
    async (reason) => {
      listPushOnlyProductsMock.mockResolvedValue([CONNECTED_PRINTKIT]);
      metricsBySlug({ printkit: { ...DOWN, reason } });

      await show();

      expect(
        screen.getByText("1 reporting. Unavailable: PrintKit."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/product(s)? reporting/)).toBeNull();
    },
  );

  it("names a live kit that is down beside the counts", async () => {
    listLiveProductsMock.mockResolvedValue([PRODUCT, LOOP]);
    listPushOnlyProductsMock.mockResolvedValue([PRINTKIT]);
    metricsBySlug({ loopkit: DOWN });

    await show();

    expect(
      screen.getByText("1 reporting · 1 down. Unavailable: Loop Kit."),
    ).toBeInTheDocument();
    expect(tile("Loop Kit").getByText("Unavailable")).toBeInTheDocument();
  });

  it("does not claim all while a push-only kit is lagging", async () => {
    listPushOnlyProductsMock.mockResolvedValue([CONNECTED_PRINTKIT]);
    metricsBySlug({ printkit: slow() });

    await show();

    expect(
      screen.getByText("1 reporting. Lagging: PrintKit."),
    ).toBeInTheDocument();
  });

  it("keeps a reporting push-only kit out of the count", async () => {
    listLiveProductsMock.mockResolvedValue([PRODUCT, LOOP]);
    listPushOnlyProductsMock.mockResolvedValue([CONNECTED_PRINTKIT]);

    await show();

    expect(fetchProductMetricsMock).toHaveBeenCalledWith(CONNECTED_PRINTKIT);
    expect(screen.getByText("All 2 products reporting")).toBeInTheDocument();
  });
});

describe("plan payments marked as paid", () => {
  const claimed = (i: number) => ({
    id: `o${i}`,
    vendorId: `v${i}`,
    planSlug: "event_pass",
    amountCents: 1400,
  });

  beforeEach(() => {
    vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
  });

  it("lists them first, linked to the plan orders page", async () => {
    listClaimedOrdersMock.mockResolvedValue([claimed(1)]);
    listOpenSupportMessagesMock.mockResolvedValue([message(1)]);

    await show();

    const link = screen.getByRole("link", { name: "payer@x.sg" });
    expect(link).toHaveAttribute("href", "/admin/plan-orders");
    expect(
      screen.getByText("Event Pass, S$14.00, marked as paid."),
    ).toBeInTheDocument();
    expect(
      link.compareDocumentPosition(screen.getByText("help1@x.sg")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("names an unreadable vendor Unknown and counts the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vendorEmailMock.mockRejectedValue(new Error("boom"));
    listClaimedOrdersMock.mockResolvedValue([1, 2, 3, 4, 5, 6, 7].map(claimed));

    await show();

    expect(screen.getAllByRole("link", { name: "Unknown" })).toHaveLength(5);
    expect(
      screen.getByRole("link", { name: "2 more plan payments" }),
    ).toHaveAttribute("href", "/admin/plan-orders");
    expect(vendorEmailMock).toHaveBeenCalledTimes(5);
  });

  it("says when they could not be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    listClaimedOrdersMock.mockRejectedValue(new Error("boom"));

    await show();

    expect(
      screen.getByRole("link", { name: "Plan orders could not be loaded" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Nothing needs attention."),
    ).not.toBeInTheDocument();
  });

  it("does not read them while plan orders are off", async () => {
    vi.stubEnv("PLAN_ORDERS_ENABLED", "");
    await show();
    expect(listClaimedOrdersMock).not.toHaveBeenCalled();
    expect(screen.getByText("Nothing needs attention.")).toBeInTheDocument();
  });
});
