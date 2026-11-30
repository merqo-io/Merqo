import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  loadVendorContext: vi.fn(),
  startPlanOrder: vi.fn(),
}));
vi.mock("@/lib/vendor", () => ({ loadVendorContext: m.loadVendorContext }));
vi.mock("@/lib/plan-orders/service", () => ({
  startPlanOrder: m.startPlanOrder,
}));

import { startPlanOrderAction } from "./plan-orders";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
  vi.stubEnv("PLAN_ORDERS_RETURN_ORIGIN", "https://merqo.test");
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
      interval: "month",
      returnUrl: "https://merqo.test/api/plan-orders/return",
    });
  });

  it("passes a yearly interval through", async () => {
    await startPlanOrderAction("tier-a", "year");
    expect(m.startPlanOrder).toHaveBeenCalledWith(
      expect.objectContaining({ interval: "year" }),
    );
  });

  it("rejects an unknown interval", async () => {
    expect((await startPlanOrderAction("tier-a", "week")).success).toBe(false);
    expect(m.startPlanOrder).not.toHaveBeenCalled();
  });

  it("offers the service no way to set the amount or founder flag", async () => {
    await startPlanOrderAction("tier-a", "year");
    expect(Object.keys(m.startPlanOrder.mock.calls[0][0]).sort()).toEqual([
      "interval",
      "planSlug",
      "returnUrl",
      "vendorId",
    ]);
  });

  it("returns a generic error when the order fails", async () => {
    m.startPlanOrder.mockRejectedValue(new Error("paykit down"));
    const res = await startPlanOrderAction("tier-a");
    expect(res.success).toBe(false);
  });

  it("refuses when the return origin is not configured", async () => {
    vi.stubEnv("PLAN_ORDERS_RETURN_ORIGIN", "");
    expect((await startPlanOrderAction("tier-a")).success).toBe(false);
    expect(m.startPlanOrder).not.toHaveBeenCalled();
  });

  it("keeps only the origin of the configured value", async () => {
    vi.stubEnv("PLAN_ORDERS_RETURN_ORIGIN", "https://merqo.test/some/path?x=1");
    await startPlanOrderAction("tier-a");
    expect(m.startPlanOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        returnUrl: "https://merqo.test/api/plan-orders/return",
      }),
    );
  });
});
