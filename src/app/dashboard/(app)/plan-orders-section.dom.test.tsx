// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const m = vi.hoisted(() => ({
  loadPlanCatalog: vi.fn(),
  enabled: vi.fn(),
  listOwnOrders: vi.fn(),
  listActiveHoldings: vi.fn(),
}));
vi.mock("@/lib/pricing/catalog", () => ({
  loadPlanCatalog: m.loadPlanCatalog,
}));
vi.mock("@/lib/plan-orders/flag", () => ({ planOrdersEnabled: m.enabled }));
vi.mock("@/lib/plan-orders/service", () => ({
  orderAmountCents: () => 1500,
}));
vi.mock("@/lib/plan-orders/store", () => ({
  listOwnOrders: m.listOwnOrders,
  listActiveHoldings: m.listActiveHoldings,
}));
vi.mock("@/app/actions/plan-orders", () => ({ startPlanOrderAction: vi.fn() }));

import { PlanOrdersSection } from "./plan-orders-section";

function order(over: Record<string, unknown>) {
  return {
    id: "o1",
    vendorId: "v1",
    planSlug: "event_pass",
    amountCents: 1500,
    status: "granted",
    grantRef: "g1",
    ...over,
  };
}

async function renderSection() {
  render(await PlanOrdersSection());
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
    { slug: "qkit", kind: "kit", eventPass: null },
  ]);
  m.listActiveHoldings.mockResolvedValue([]);
});

describe("PlanOrdersSection plan rows", () => {
  it("shows catalog names with price lines", async () => {
    m.listOwnOrders.mockResolvedValue([]);
    await renderSection();
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(rows[0]).toContain("Event Pass: S$15.00 per event, up to 3 days");
    expect(rows[1]).toContain("Pro: S$15.00 a month");
  });

  it("names open orders by catalog name", async () => {
    m.listOwnOrders.mockResolvedValue([
      order({ planSlug: "qkit", status: "pending", grantRef: null }),
    ]);
    await renderSection();
    expect(screen.getByText("Pro: Waiting for your payment")).toBeTruthy();
  });
});

describe("PlanOrdersSection granted orders", () => {
  it("shows a running event pass with its Singapore end date", async () => {
    m.listOwnOrders.mockResolvedValue([order({})]);
    m.listActiveHoldings.mockResolvedValue([
      { grantRef: "g1", kind: "event_pass", endsAt: "2026-12-05T18:00:00Z" },
    ]);
    await renderSection();
    // 18:00 UTC is already the 6th in Singapore.
    expect(screen.getByText("Event Pass active until 6 Dec 2026")).toBeTruthy();
    expect(screen.getByText("Running")).toBeTruthy();
    expect(m.listActiveHoldings).toHaveBeenCalledWith("v1", ["g1"]);
  });

  it("hides a granted order whose pass has ended", async () => {
    m.listOwnOrders.mockResolvedValue([order({})]);
    await renderSection();
    expect(screen.queryByText(/active/i)).toBeNull();
    expect(
      screen.getAllByRole("button", { name: "Pay by PayNow" }),
    ).toHaveLength(2);
  });

  it("shows an active monthly plan with its renewal date", async () => {
    m.listOwnOrders.mockResolvedValue([
      order({ planSlug: "qkit", grantRef: "s1" }),
    ]);
    m.listActiveHoldings.mockResolvedValue([
      { grantRef: "s1", kind: "subscription", endsAt: "2026-12-30T00:00:00Z" },
    ]);
    await renderSection();
    expect(
      screen.getByText("Pro plan active, renews 30 Dec 2026"),
    ).toBeTruthy();
  });

  it("only asks about the vendor's own granted orders", async () => {
    m.listOwnOrders.mockResolvedValue([
      order({ id: "o2", status: "pending", grantRef: null }),
    ]);
    await renderSection();
    expect(m.listActiveHoldings).not.toHaveBeenCalled();
  });

  it("still renders the section when the holdings read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.listOwnOrders.mockResolvedValue([order({})]);
    m.listActiveHoldings.mockRejectedValue(new Error("boom"));
    await renderSection();
    expect(screen.getByText("Pay for a plan")).toBeTruthy();
  });
});
