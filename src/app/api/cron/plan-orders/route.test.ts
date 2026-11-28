import { beforeEach, describe, expect, it, vi } from "vitest";

const reconcileOpenOrders = vi.hoisted(() => vi.fn());
vi.mock("@/lib/plan-orders/service", () => ({ reconcileOpenOrders }));

import { GET } from "./route";

const call = (authorization?: string) =>
  GET(
    new Request("https://merqo.test/api/cron/plan-orders", {
      headers: authorization ? { authorization } : {},
    }),
  );

describe("GET /api/cron/plan-orders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
    reconcileOpenOrders.mockResolvedValue({
      checked: 2,
      granted: 1,
      expired: 0,
      failed: 0,
    });
  });

  it("is a 404 no-op with the flag off, even with the right secret", async () => {
    for (const value of ["", "false", "TRUE", "1"]) {
      vi.stubEnv("PLAN_ORDERS_ENABLED", value);
      expect((await call("Bearer s3cret")).status).toBe(404);
    }
    expect(reconcileOpenOrders).not.toHaveBeenCalled();
  });

  it("rejects a request with no bearer token", async () => {
    expect((await call()).status).toBe(401);
    expect(reconcileOpenOrders).not.toHaveBeenCalled();
  });

  it("rejects the wrong secret", async () => {
    expect((await call("Bearer nope")).status).toBe(401);
    expect(reconcileOpenOrders).not.toHaveBeenCalled();
  });

  it("rejects everything when CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
  });

  it("runs the sweep for the right secret", async () => {
    const res = await call("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ checked: 2, granted: 1 });
    expect(reconcileOpenOrders).toHaveBeenCalledWith({ by: "cron" });
  });

  it("reports a failed sweep as 500", async () => {
    reconcileOpenOrders.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await call("Bearer s3cret")).status).toBe(500);
  });
});
