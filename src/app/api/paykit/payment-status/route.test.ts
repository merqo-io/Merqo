import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const m = vi.hoisted(() => ({
  reconcileFromCallback: vi.fn(),
  rateLimit: vi.fn(),
}));
vi.mock("@/lib/plan-orders/service", () => ({
  reconcileFromCallback: m.reconcileFromCallback,
}));
vi.mock("@/lib/rate-limit", () => ({
  clientIp: () => "1.2.3.4",
  rateLimit: m.rateLimit,
  UNKNOWN_IP: "unknown",
}));

import { POST } from "./route";

const ID = "3f2b8c1e-7d4a-4b9e-a1c2-5d6e7f8a9b0c";

const call = (
  body: unknown = { order_ref: ID, status: "claimed" },
  auth: string | null = "Bearer s3cret",
) =>
  POST(
    new Request("https://merqo.test/api/paykit/payment-status", {
      method: "POST",
      headers: auth ? { authorization: auth } : {},
      body: typeof body === "string" ? body : JSON.stringify(body),
    }) as NextRequest,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
  vi.stubEnv("PAYKIT_CALLBACK_SECRET", "s3cret");
  m.rateLimit.mockResolvedValue(true);
  m.reconcileFromCallback.mockResolvedValue("handled");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/paykit/payment-status", () => {
  it("reconciles the order and says nothing about it", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ ok: true });
    expect(m.reconcileFromCallback).toHaveBeenCalledWith(ID);
  });

  it.each([
    [404, 0, () => vi.stubEnv("PLAN_ORDERS_ENABLED", "")],
    [429, 0, () => m.rateLimit.mockResolvedValue(false)],
    [404, 1, () => m.reconcileFromCallback.mockResolvedValue("not_found")],
    [503, 1, () => m.reconcileFromCallback.mockRejectedValue(new Error("x"))],
  ])("answers %i (%#)", async (status, reconciled, arrange) => {
    arrange();
    expect((await call()).status).toBe(status);
    expect(m.reconcileFromCallback).toHaveBeenCalledTimes(reconciled);
  });

  it.each([
    [401, { order_ref: ID }, null],
    [401, { order_ref: ID }, "Bearer wrong!"],
    [401, { order_ref: ID }, "s3cret"],
    [400, "not json"],
    [400, {}],
    [400, { order_ref: "order-1" }],
  ])("refuses with %i (%#)", async (status, body, auth?: string | null) => {
    expect((await call(body, auth)).status).toBe(status);
    expect(m.reconcileFromCallback).not.toHaveBeenCalled();
  });

  it("rejects everything while the secret is unset", async () => {
    vi.stubEnv("PAYKIT_CALLBACK_SECRET", "");
    expect((await call({ order_ref: ID }, "Bearer ")).status).toBe(401);
  });
});
