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

  it("is not there while plan orders are off", async () => {
    vi.stubEnv("PLAN_ORDERS_ENABLED", "");
    expect((await call()).status).toBe(404);
    expect(m.reconcileFromCallback).not.toHaveBeenCalled();
  });

  it("refuses a caller over the limit", async () => {
    m.rateLimit.mockResolvedValue(false);
    expect((await call()).status).toBe(429);
    expect(m.reconcileFromCallback).not.toHaveBeenCalled();
  });

  it.each([null, "Bearer wrong!", "s3cret"])(
    "refuses the authorization %s",
    async (auth) => {
      expect((await call({ order_ref: ID }, auth)).status).toBe(401);
      expect(m.reconcileFromCallback).not.toHaveBeenCalled();
    },
  );

  it("rejects everything while the secret is unset", async () => {
    vi.stubEnv("PAYKIT_CALLBACK_SECRET", "");
    expect((await call({ order_ref: ID }, "Bearer ")).status).toBe(401);
  });

  it.each(["not json", {}, { order_ref: "order-1" }])(
    "rejects the body %s",
    async (body) => {
      expect((await call(body)).status).toBe(400);
      expect(m.reconcileFromCallback).not.toHaveBeenCalled();
    },
  );

  it("answers 404 for an order it does not have", async () => {
    m.reconcileFromCallback.mockResolvedValue("not_found");
    expect((await call()).status).toBe(404);
  });

  it("asks for a retry when PayKit or the database fails", async () => {
    m.reconcileFromCallback.mockRejectedValue(new Error("down"));
    expect((await call()).status).toBe(503);
  });
});
