import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const m = vi.hoisted(() => ({
  team: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  listRecent: vi.fn(),
  listOwn: vi.fn(),
  vendorEmail: vi.fn(),
  isStuck: vi.fn(),
  catalog: vi.fn(),
}));
vi.mock("next/navigation", () => ({ notFound: m.notFound }));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: m.team }));
vi.mock("@/lib/pricing/catalog", () => ({ loadPlanCatalog: m.catalog }));
vi.mock("@/lib/entitlements/store", () => ({
  loadVendorSubscriptions: async () => [],
}));
vi.mock("@/lib/entitlements/founder-offer", () => ({
  loadFounderOffer: async () => ({ open: false, spotsLeft: 0 }),
}));
vi.mock("@/lib/plan-orders/store", () => ({
  listRecentOrders: m.listRecent,
  listOwnOrders: m.listOwn,
  listActivePasses: async () => [],
  vendorEmail: m.vendorEmail,
}));
vi.mock("@/lib/plan-orders/service", () => ({
  isStuckGrant: m.isStuck,
  orderAmountCents: (p: { cents: number | null }) => p.cents,
}));
vi.mock("@/app/admin/plan-orders/order-buttons", () => ({
  OrderButtons: (p: { id: string; stuck: boolean }) => (
    <span>{`buttons ${p.id} stuck=${p.stuck}`}</span>
  ),
}));
vi.mock("@/app/dashboard/(app)/pay-by-paynow-button", () => ({
  PayByPayNowButton: (p: { planSlug: string }) => (
    <span>{`pay ${p.planSlug}`}</span>
  ),
}));

import PlanOrdersPage from "@/app/admin/plan-orders/page";
import { PlanOrdersSection } from "@/app/dashboard/(app)/plan-orders-section";

function order(over: Record<string, unknown> = {}) {
  return {
    id: "o1",
    vendorId: "v1",
    planSlug: "tier_a",
    amountCents: 1500,
    interval: "month",
    founder: false,
    status: "pending",
    createdAt: "2026-11-01T00:00:00Z",
    grantRef: null,
    grantedBy: null,
    problem: null,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
  m.team.mockResolvedValue({ user: { id: "admin-1" } });
  m.vendorEmail.mockResolvedValue("v@test.sg");
  m.isStuck.mockReturnValue(false);
  m.listRecent.mockResolvedValue([]);
  m.listOwn.mockResolvedValue([]);
  m.catalog.mockResolvedValue([{ slug: "tier_a", cents: 1500 }]);
});

it("hides the admin page while the flag is off", async () => {
  vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
  await expect(PlanOrdersPage()).rejects.toThrow("NEXT_NOT_FOUND");
});

it("shows an empty state when there are no orders", async () => {
  expect(renderToStaticMarkup(await PlanOrdersPage())).toContain(
    "No plan orders yet.",
  );
});

it("lists orders with the vendor, actor, problem and stuck notice", async () => {
  m.isStuck.mockReturnValue(true);
  m.listRecent.mockResolvedValue([
    order({ status: "confirmed", grantRef: "sub-1", grantedBy: "cron" }),
    order({ id: "o2", vendorId: "v2", problem: "Amount differs" }),
  ]);
  m.vendorEmail.mockImplementation(async (id: string) => {
    if (id === "v2") throw new Error("no auth user");
    return "v@test.sg";
  });
  const html = renderToStaticMarkup(await PlanOrdersPage());
  expect(html).toContain("v@test.sg");
  expect(html).toContain("v2");
  expect(html).toContain("grant sub-1");
  expect(html).toContain("granted by cron");
  expect(html).toContain("Paid, but the grant did not finish.");
  expect(html).toContain("Needs attention: Amount differs");
  expect(html).toContain("buttons o1 stuck=true");
});

it("renders nothing on the dashboard while the flag is off", async () => {
  vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
  expect(await PlanOrdersSection({ vendorId: "v1" })).toBeNull();
});

it("renders nothing when the read fails or no plan can be ordered", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  m.listOwn.mockRejectedValue(new Error("down"));
  expect(await PlanOrdersSection({ vendorId: "v1" })).toBeNull();
  m.listOwn.mockResolvedValue([]);
  m.catalog.mockResolvedValue([{ slug: "free", cents: null }]);
  expect(await PlanOrdersSection({ vendorId: "v1" })).toBeNull();
});

it("lists payable plans and the status of open orders only", async () => {
  m.listOwn.mockResolvedValue([
    order({ status: "paid_claimed" }),
    order({ id: "o2", status: "granted" }),
  ]);
  const html = renderToStaticMarkup(
    await PlanOrdersSection({ vendorId: "v1" }),
  );
  expect(html).toContain("pay tier_a");
  expect(html).toContain("Payment reported, waiting for confirmation");
  expect(html).not.toContain("Active");
});

it("shows the interval and a Founder badge per order", async () => {
  m.listRecent.mockResolvedValue([
    order({ interval: "year", founder: true, amountCents: 14900 }),
    order({ id: "o2" }),
  ]);
  const html = renderToStaticMarkup(await PlanOrdersPage());
  expect(html).toContain("yearly");
  expect(html).toContain("monthly");
  expect(html.match(/Founder/g)).toHaveLength(1);
});
