// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const m = vi.hoisted(() => ({
  loadPlanCatalog: vi.fn(),
  enabled: vi.fn(),
  listOwnOrders: vi.fn(),
  listActivePasses: vi.fn(),
  loadVendorSubscriptions: vi.fn(),
  periodStartSupported: vi.fn(),
  loadFounderOffer: vi.fn(),
}));
vi.mock("@/lib/pricing/catalog", () => ({
  loadPlanCatalog: m.loadPlanCatalog,
}));
vi.mock("@/lib/plan-orders/flag", () => ({ planOrdersEnabled: m.enabled }));
vi.mock("@/lib/entitlements/founder-offer", () => ({
  loadFounderOffer: m.loadFounderOffer,
}));
vi.mock("@/lib/entitlements/store", () => ({
  loadVendorSubscriptions: m.loadVendorSubscriptions,
}));
vi.mock("@/lib/plan-orders/service", () => ({
  orderAmountCents: (
    p: { kind: string },
    interval = "month",
    founder = false,
  ) => {
    if (p.kind === "event_pass") return 1500;
    const monthly = founder ? 1490 : 1990;
    return interval === "year" ? monthly * 10 : monthly;
  },
}));
vi.mock("@/lib/plan-orders/store", () => ({
  listOwnOrders: m.listOwnOrders,
  listActivePasses: m.listActivePasses,
  periodStartSupported: m.periodStartSupported,
}));
vi.mock("@/app/actions/plan-orders", () => ({ startPlanOrderAction: vi.fn() }));

import { PlanOrdersSection } from "./plan-orders-section";

function order(over: Record<string, unknown>) {
  return {
    id: "o1",
    vendorId: "v1",
    planSlug: "event_pass",
    amountCents: 1500,
    interval: "month",
    founder: false,
    status: "granted",
    grantRef: "g1",
    ...over,
  };
}

const DAY = 86_400_000;
const NOW = Date.now();
const inDays = (days: number) => new Date(NOW + days * DAY).toISOString();
const END = (days = 20) => inDays(days);
const sg = (iso: string) =>
  new Intl.DateTimeFormat("en-SG", {
    timeZone: "Asia/Singapore",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));

function sub(over: Record<string, unknown> = {}) {
  return {
    id: "s1",
    planSlug: "qkit",
    interval: "month",
    status: "active",
    source: "admin_manual",
    currentPeriodEnd: inDays(20),
    founder: false,
    scheduledPlanSlug: null,
    ...over,
  };
}

async function renderSection() {
  render(await PlanOrdersSection({ vendorId: "v1" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  m.enabled.mockReturnValue(true);
  m.loadPlanCatalog.mockResolvedValue([
    {
      slug: "event_pass",
      kind: "event_pass",
      eventPass: { durationDays: 3 },
    },
    {
      slug: "qkit",
      kind: "kit",
      eventPass: null,
      founderMonthlyCents: 1490,
    },
  ]);
  m.listActivePasses.mockResolvedValue([]);
  m.loadVendorSubscriptions.mockResolvedValue([]);
  m.periodStartSupported.mockResolvedValue(true);
  m.loadFounderOffer.mockResolvedValue({ open: false, spotsLeft: 0 });
  m.loadFounderOffer.mockResolvedValue({ cap: 20, spotsLeft: 7 });
});

describe("PlanOrdersSection plan rows", () => {
  it("shows catalog names with price lines", async () => {
    m.listOwnOrders.mockResolvedValue([]);
    await renderSection();
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(rows[0]).toContain("Event Pass: S$15.00 per event, up to 3 days");
    expect(rows[1]).toContain("Pro");
    expect(rows[1]).not.toContain("Founder price");
    expect(
      screen.getByRole("button", { name: "Pay monthly (S$19.90 a month)" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Pay yearly (S$199.00 a year, 2 months free)",
      }),
    ).toBeTruthy();
  });

  it("shows founder prices and the spots line when the vendor is eligible", async () => {
    m.loadFounderOffer.mockResolvedValue({ open: true, spotsLeft: 5 });
    m.listOwnOrders.mockResolvedValue([]);
    await renderSection();
    expect(
      screen.getByRole("button", { name: "Pay monthly (S$14.90 a month)" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Pay yearly (S$149.00 a year, 2 months free)",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Founder price, locked in while you stay subscribed · Limited spots",
      ),
    ).toBeTruthy();
  });

  it("keeps the event pass to a single button", async () => {
    m.listOwnOrders.mockResolvedValue([]);
    await renderSection();
    expect(
      screen.getAllByRole("button", { name: "Pay by PayNow" }),
    ).toHaveLength(1);
  });

  it("names open orders by catalog name", async () => {
    m.listOwnOrders.mockResolvedValue([
      order({ planSlug: "qkit", status: "pending", grantRef: null }),
    ]);
    await renderSection();
    expect(screen.getByText("Pro: Waiting for your payment")).toBeTruthy();
  });

  it("reads a rejected order as payment not found until a newer one", async () => {
    const rejected = order({
      planSlug: "qkit",
      status: "cancelled",
      problem: "payment not found, rejected by staff",
      grantRef: null,
    });
    m.listOwnOrders.mockResolvedValue([rejected]);
    await renderSection();
    expect(screen.getByText("Pro: Payment not found")).toBeTruthy();
    cleanup();
    const newer = order({ planSlug: "qkit", status: "pending" });
    m.listOwnOrders.mockResolvedValue([newer, rejected]);
    await renderSection();
    expect(screen.queryByText("Pro: Payment not found")).toBeNull();
  });
});

describe("PlanOrdersSection granted orders", () => {
  it("shows a running event pass with its Singapore end date", async () => {
    m.listOwnOrders.mockResolvedValue([order({})]);
    m.listActivePasses.mockResolvedValue([
      { grantRef: "g1", kind: "event_pass", endsAt: "2026-12-05T18:00:00Z" },
    ]);
    await renderSection();
    // 18:00 UTC is already the 6th in Singapore.
    expect(screen.getByText("Event Pass active until 6 Dec 2026")).toBeTruthy();
    expect(screen.getByText("Running")).toBeTruthy();
    expect(m.listActivePasses).toHaveBeenCalledWith("v1", ["g1"]);
  });

  it("hides a granted order whose pass has ended", async () => {
    m.listOwnOrders.mockResolvedValue([order({})]);
    await renderSection();
    expect(screen.queryByText(/active/i)).toBeNull();
    expect(
      screen.getAllByRole("button", { name: "Pay by PayNow" }),
    ).toHaveLength(1);
  });

  it("shows an active monthly plan with its end date", async () => {
    m.listOwnOrders.mockResolvedValue([
      order({ planSlug: "qkit", grantRef: "s1" }),
    ]);
    m.loadVendorSubscriptions.mockResolvedValue([sub()]);
    await renderSection();
    expect(
      screen.getByText(`Pro, monthly, active until ${sg(END())}`),
    ).toBeTruthy();
  });

  it("shows one line for a renewed plan's several orders", async () => {
    m.listOwnOrders.mockResolvedValue([
      order({ id: "o2", planSlug: "qkit", grantRef: "s1" }),
      order({ id: "o1", planSlug: "qkit", grantRef: "s1" }),
    ]);
    m.loadVendorSubscriptions.mockResolvedValue([sub({ interval: "year" })]);
    await renderSection();
    expect(screen.getAllByText(/^Pro, yearly/)).toHaveLength(1);
  });

  it("never says a past date renews", async () => {
    m.listOwnOrders.mockResolvedValue([
      order({ planSlug: "qkit", grantRef: "s1" }),
    ]);
    m.loadVendorSubscriptions.mockResolvedValue([
      sub({ currentPeriodEnd: inDays(-30) }),
    ]);
    await renderSection();
    expect(
      screen.getByText(`Pro, monthly, ended ${sg(END(-30))}`),
    ).toBeTruthy();
    expect(screen.queryByText(/renews/)).toBeNull();
  });

  it("only asks about the vendor's own granted orders", async () => {
    m.listOwnOrders.mockResolvedValue([
      order({ id: "o2", status: "pending", grantRef: null }),
    ]);
    await renderSection();
    expect(m.listActivePasses).toHaveBeenCalledWith("v1", []);
  });

  it("still renders the section when the holdings read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.listOwnOrders.mockResolvedValue([order({})]);
    m.listActivePasses.mockRejectedValue(new Error("boom"));
    await renderSection();
    expect(screen.getByText("Pay for a plan")).toBeTruthy();
  });
});

describe("PlanOrdersSection renewal", () => {
  const monthly = () => screen.queryByRole("button", { name: /^Pay monthly/ });

  const show = async (over: Record<string, unknown>) => {
    m.listOwnOrders.mockResolvedValue([]);
    m.loadVendorSubscriptions.mockResolvedValue([sub(over)]);
    await renderSection();
  };

  it("hides the pay buttons more than 7 days before the end", async () => {
    await show({});
    expect(
      screen.getByText(
        `Active until ${sg(inDays(20))}. You can renew from ${sg(inDays(13))}.`,
      ),
    ).toBeTruthy();
    expect(monthly()).toBeNull();
  });

  it.each([
    [3, () => `Active until ${sg(inDays(3))}. Renew now to keep it going.`],
    [-2, () => `Renewal due. Your plan stays on until ${sg(inDays(5))}.`],
    [-30, () => `Your plan ended on ${sg(inDays(-30))}.`],
  ])("offers to pay with %i days left", async (days, copy) => {
    await show({ currentPeriodEnd: inDays(days) });
    expect(screen.getByText(copy())).toBeTruthy();
    expect(monthly()).toBeTruthy();
  });

  it("sends a scheduled change to contact us", async () => {
    await show({ scheduledPlanSlug: "other" });
    expect(
      screen.getByText("Contact us to change or renew this plan."),
    ).toBeTruthy();
    expect(monthly()).toBeNull();
  });

  it("keeps the founder price on renewal without the spots line", async () => {
    m.loadFounderOffer.mockResolvedValue({ open: true, spotsLeft: 5 });
    await show({ founder: true, currentPeriodEnd: inDays(3) });
    expect(
      screen.getByRole("button", { name: "Pay monthly (S$14.90 a month)" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Limited spots/)).toBeNull();
  });

  it.each([
    [20, () => `Active until ${sg(inDays(20))}.`],
    [3, () => `Active until ${sg(inDays(3))}.`],
    [-2, () => `Renewal due. Your plan stays on until ${sg(inDays(5))}.`],
    [-30, () => `Your plan ended on ${sg(inDays(-30))}.`],
  ])(
    "offers no renewal before the column exists, %i days left",
    async (days, copy) => {
      m.periodStartSupported.mockResolvedValue(false);
      await show({ currentPeriodEnd: inDays(days) });
      expect(screen.getByText(copy())).toBeTruthy();
      expect(monthly()).toBeNull();
    },
  );

  it("keeps first purchase buttons before the column exists", async () => {
    m.periodStartSupported.mockResolvedValue(false);
    m.listOwnOrders.mockResolvedValue([]);
    await renderSection();
    expect(monthly()).toBeTruthy();
  });
});
