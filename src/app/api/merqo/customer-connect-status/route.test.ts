import { describe, it, expect, vi, beforeEach } from "vitest";

const customerNotifySecretOk = vi.fn();
vi.mock("@/lib/customer-notify-auth", () => ({
  customerNotifySecretOk: (...args: unknown[]) =>
    customerNotifySecretOk(...args),
}));

vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit")>()),
  rateLimit: async () => true,
}));

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({ rpc }),
}));

import { POST } from "./route";

const VENDOR_ID = "00000000-0000-4000-8000-000000000001";

function makeRequest(body: unknown): Request {
  return new Request(
    "https://merqo.example.com/api/merqo/customer-connect-status",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

beforeEach(() => {
  customerNotifySecretOk.mockReturnValue(true);
  rpc.mockReset();
  rpc.mockResolvedValue({ data: false, error: null });
});

describe("POST /api/merqo/customer-connect-status", () => {
  it("401s without a valid bearer", async () => {
    customerNotifySecretOk.mockReturnValue(false);
    const res = await POST(
      makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }),
    );
    expect(res.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("400s on a malformed body", async () => {
    const bad = await POST(makeRequest({ vendor_id: "nope", notify_ref: "r" }));
    const missing = await POST(makeRequest({ vendor_id: VENDOR_ID }));
    expect(bad.status).toBe(400);
    expect(missing.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("400s on invalid JSON", async () => {
    const res = await POST(
      new Request(
        "https://merqo.example.com/api/merqo/customer-connect-status",
        {
          method: "POST",
          body: "{",
        },
      ),
    );
    expect(res.status).toBe(400);
  });

  it("returns connected:true and passes the args to the RPC", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const res = await POST(
      makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ connected: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("customer_telegram_connected", {
      p_vendor_id: VENDOR_ID,
      p_notify_ref: "qkit:o1",
    });
  });

  it("returns connected:false when the RPC says no", async () => {
    const res = await POST(
      makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }),
    );
    expect(await res.json()).toEqual({ connected: false });
  });

  it("never calls the claiming RPC", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    await POST(makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }));
    expect(rpc).not.toHaveBeenCalledWith(
      "claim_customer_by_notify_ref",
      expect.anything(),
    );
  });

  it("500s on an RPC error without leaking details", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const res = await POST(
      makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }),
    );
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("boom");
  });
});
