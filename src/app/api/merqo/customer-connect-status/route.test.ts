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

const limit = vi.fn();
const not = vi.fn(() => ({ limit }));
const eq = vi.fn();
eq.mockImplementation(() => ({ eq, not }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));
const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({ from, rpc }),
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
  from.mockClear();
  select.mockClear();
  eq.mockClear();
  not.mockClear();
  rpc.mockReset();
  limit.mockReset();
  limit.mockResolvedValue({ data: [], error: null });
});

describe("POST /api/merqo/customer-connect-status", () => {
  it("401s without a valid bearer", async () => {
    customerNotifySecretOk.mockReturnValue(false);
    const res = await POST(
      makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }),
    );
    expect(res.status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });

  it("400s on a malformed body", async () => {
    const bad = await POST(makeRequest({ vendor_id: "nope", notify_ref: "r" }));
    const missing = await POST(makeRequest({ vendor_id: VENDOR_ID }));
    expect(bad.status).toBe(400);
    expect(missing.status).toBe(400);
    expect(from).not.toHaveBeenCalled();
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

  it("returns connected:true when a linked customer holds the ref", async () => {
    limit.mockResolvedValue({ data: [{ id: "c1" }], error: null });
    const res = await POST(
      makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ connected: true });
    expect(from).toHaveBeenCalledWith("customers");
    expect(select).toHaveBeenCalledWith("id");
    expect(eq).toHaveBeenCalledWith("vendor_id", VENDOR_ID);
    expect(eq).toHaveBeenCalledWith("pending_notify_ref", "qkit:o1");
    expect(not).toHaveBeenCalledWith("telegram_chat_id", "is", null);
  });

  it("returns connected:false when no row matches", async () => {
    const res = await POST(
      makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }),
    );
    expect(await res.json()).toEqual({ connected: false });
  });

  it("never claims or clears the ref", async () => {
    limit.mockResolvedValue({ data: [{ id: "c1" }], error: null });
    await POST(makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }));
    expect(rpc).not.toHaveBeenCalled();
  });

  it("500s on a database error without leaking details", async () => {
    limit.mockResolvedValue({ data: null, error: { message: "boom" } });
    const res = await POST(
      makeRequest({ vendor_id: VENDOR_ID, notify_ref: "qkit:o1" }),
    );
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("boom");
  });
});
