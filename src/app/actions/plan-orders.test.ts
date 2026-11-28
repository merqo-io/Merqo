import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  loadVendorContext: vi.fn(),
  startPlanOrder: vi.fn(),
  headers: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: m.headers }));
vi.mock("@/lib/vendor", () => ({ loadVendorContext: m.loadVendorContext }));
vi.mock("@/lib/plan-orders/service", () => ({
  startPlanOrder: m.startPlanOrder,
}));

import { startPlanOrderAction } from "./plan-orders";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
  m.headers.mockResolvedValue(
    new Headers({ host: "merqo.test", "x-forwarded-proto": "https" }),
  );
  m.loadVendorContext.mockResolvedValue({ user: { id: "vendor-1" } });
  m.startPlanOrder.mockResolvedValue({ ok: true, url: "https://pay.test/x" });
});

describe("startPlanOrderAction", () => {
  it("refuses with the flag off", async () => {
    vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
    expect((await startPlanOrderAction("tier-a")).success).toBe(false);
    expect(m.startPlanOrder).not.toHaveBeenCalled();
  });

  it("requires a signed-in vendor", async () => {
    m.loadVendorContext.mockResolvedValue({ user: null });
    expect((await startPlanOrderAction("tier-a")).success).toBe(false);
    expect(m.startPlanOrder).not.toHaveBeenCalled();
  });

  it("orders for the session user, never a client-supplied id", async () => {
    expect(await startPlanOrderAction("tier-a")).toEqual({
      success: true,
      url: "https://pay.test/x",
    });
    expect(m.startPlanOrder).toHaveBeenCalledWith({
      vendorId: "vendor-1",
      planSlug: "tier-a",
      returnUrl: "https://merqo.test/api/plan-orders/return",
    });
  });

  it("returns a generic error when the order fails", async () => {
    m.startPlanOrder.mockRejectedValue(new Error("paykit down"));
    const res = await startPlanOrderAction("tier-a");
    expect(res.success).toBe(false);
  });
});
