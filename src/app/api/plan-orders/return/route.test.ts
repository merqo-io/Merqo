import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  loadVendorContext: vi.fn(),
  reconcileOpenOrders: vi.fn(),
}));
vi.mock("@/lib/vendor", () => ({ loadVendorContext: m.loadVendorContext }));
vi.mock("@/lib/plan-orders/service", () => ({
  reconcileOpenOrders: m.reconcileOpenOrders,
}));

import { GET } from "./route";

const call = () =>
  GET(new Request("https://merqo.test/api/plan-orders/return"));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
  m.loadVendorContext.mockResolvedValue({ user: { id: "vendor-1" } });
  m.reconcileOpenOrders.mockResolvedValue({});
});

describe("GET /api/plan-orders/return", () => {
  it("is a 404 no-op with the flag off", async () => {
    vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
    expect((await call()).status).toBe(404);
    expect(m.loadVendorContext).not.toHaveBeenCalled();
    expect(m.reconcileOpenOrders).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to login without reconciling", async () => {
    m.loadVendorContext.mockResolvedValue({ user: null });
    const res = await call();
    expect(res.headers.get("location")).toBe("https://merqo.test/login");
    expect(m.reconcileOpenOrders).not.toHaveBeenCalled();
  });

  it("reconciles only the signed-in vendor's orders then goes to the dashboard", async () => {
    const res = await call();
    expect(m.reconcileOpenOrders).toHaveBeenCalledWith(
      { by: "return" },
      "vendor-1",
    );
    expect(res.headers.get("location")).toBe(
      "https://merqo.test/dashboard?plan_order=1",
    );
  });

  it("still redirects when the reconcile fails", async () => {
    m.reconcileOpenOrders.mockRejectedValue(new Error("paykit down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await call()).headers.get("location")).toContain("/dashboard");
  });
});
