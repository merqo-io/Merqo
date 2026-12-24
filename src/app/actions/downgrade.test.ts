import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  loadVendorContext: vi.fn(),
  listLiveProducts: vi.fn(),
  loadVendorSubscriptions: vi.fn(),
  createSubscriptionRequest: vi.fn(),
}));
vi.mock("@/lib/vendor", () => ({
  loadVendorContext: m.loadVendorContext,
  hasActiveLinkFor: () => true,
}));
vi.mock("@/lib/products", () => ({ listLiveProducts: m.listLiveProducts }));
vi.mock("@/lib/entitlements/store", () => ({
  loadVendorSubscriptions: m.loadVendorSubscriptions,
}));
vi.mock("@/lib/subscription-requests", () => ({
  createSubscriptionRequest: m.createSubscriptionRequest,
}));

import { requestDowngrade } from "./downgrade";

const sub = (planSlug: string, days: number) => ({
  planSlug,
  status: "active",
  source: "admin_manual",
  includedKits: ["qkit"],
  currentPeriodEnd: new Date(Date.now() + days * 86_400_000).toISOString(),
});

beforeEach(() => {
  vi.clearAllMocks();
  m.loadVendorContext.mockResolvedValue({
    user: { id: "v1", email: "v@test.sg" },
    links: [],
  });
  m.listLiveProducts.mockResolvedValue([{ slug: "qkit" }]);
});

describe("requestDowngrade", () => {
  it.each([
    ["the live plan over a lapsed one", [sub("qkit", -30), sub("all", 30)]],
    ["a lapsed plan when nothing else covers the kit", [sub("all", -30)]],
  ])("asks to cancel %s", async (_name, subs) => {
    m.loadVendorSubscriptions.mockResolvedValue(subs);
    expect(await requestDowngrade("qkit")).toEqual({ success: true });
    expect(m.createSubscriptionRequest).toHaveBeenCalledWith(
      expect.objectContaining({ planSlug: "all" }),
    );
  });
});
