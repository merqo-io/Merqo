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

const maybeSingle = vi.fn();
const eq = vi.fn(() => ({ maybeSingle }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({ from }),
}));

import { POST } from "./route";

const VENDOR_ID = "00000000-0000-4000-8000-000000000001";
const URL_ = "https://merqo.example.com/api/merqo/vendor-connect-status";

function makeRequest(body: unknown): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  customerNotifySecretOk.mockReturnValue(true);
  maybeSingle.mockReset();
  maybeSingle.mockResolvedValue({ data: null, error: null });
  from.mockClear();
});

describe("POST /api/merqo/vendor-connect-status", () => {
  it("401s without a valid bearer", async () => {
    customerNotifySecretOk.mockReturnValue(false);
    const res = await POST(makeRequest({ vendor_id: VENDOR_ID }));
    expect(res.status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });

  it("400s on a malformed body", async () => {
    const bad = await POST(makeRequest({ vendor_id: "nope" }));
    const missing = await POST(makeRequest({}));
    expect(bad.status).toBe(400);
    expect(missing.status).toBe(400);
    expect(from).not.toHaveBeenCalled();
  });

  it("400s on invalid JSON", async () => {
    const res = await POST(new Request(URL_, { method: "POST", body: "{" }));
    expect(res.status).toBe(400);
  });

  it("returns linked:true without the chat id", async () => {
    maybeSingle.mockResolvedValue({
      data: { vendor_id: VENDOR_ID },
      error: null,
    });
    const res = await POST(makeRequest({ vendor_id: VENDOR_ID }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, linked: true });
    expect(from).toHaveBeenCalledWith("vendor_telegram");
    expect(select).toHaveBeenCalledWith("vendor_id");
    expect(eq).toHaveBeenCalledWith("vendor_id", VENDOR_ID);
  });

  it("returns linked:false when there is no row", async () => {
    const res = await POST(makeRequest({ vendor_id: VENDOR_ID }));
    expect(await res.json()).toEqual({ ok: true, linked: false });
  });

  it("500s on a lookup error without leaking details", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: "boom" } });
    const res = await POST(makeRequest({ vendor_id: VENDOR_ID }));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("boom");
  });
});
