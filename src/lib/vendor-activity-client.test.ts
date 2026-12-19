import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getVendorActivity } from "./vendor-activity-client";

const KIT = {
  slug: "qkit",
  app_url: "https://qkit.test",
  metrics_secret: "s1",
};

const PAYLOAD = {
  active: true,
  plan: "pro" as const,
  status: "healthy" as const,
  metrics: [{ label: "Orders (30d)", value: "42" }],
  lastActivityAt: "2026-08-20T00:00:00.000Z",
};

describe("getVendorActivity", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("returns ok:true with the parsed payload on a 200", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => PAYLOAD,
    });

    const result = await getVendorActivity(KIT, "vendor@business.sg");

    expect(result).toEqual({ ok: true, slug: "qkit", data: PAYLOAD });
  });

  it("passes firstOrderAt through when qkit reports it", async () => {
    const firstOrderAt = "2026-08-01T03:00:00.000Z";
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...PAYLOAD, firstOrderAt }),
    });

    const result = await getVendorActivity(KIT, "vendor@business.sg");

    expect(result).toEqual({
      ok: true,
      slug: "qkit",
      data: { ...PAYLOAD, firstOrderAt },
    });
  });

  it("keeps a null firstOrderAt and drops a malformed one", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...PAYLOAD, firstOrderAt: null }),
    });
    const withNull = await getVendorActivity(KIT, "vendor@business.sg");
    expect(withNull.ok && withNull.data.firstOrderAt).toBeNull();

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...PAYLOAD, firstOrderAt: "yesterday" }),
    });
    const malformed = await getVendorActivity(KIT, "vendor@business.sg");
    expect(malformed.ok && malformed.data.firstOrderAt).toBeUndefined();
  });

  it("passes paynow through, keeps null, and leaves it absent for older kits", async () => {
    const paynow = { uen: "201912345A", mobile: null };
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...PAYLOAD, paynow }),
    });
    const set = await getVendorActivity(KIT, "vendor@business.sg");
    expect(set.ok && set.data.paynow).toEqual(paynow);

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...PAYLOAD, paynow: null }),
    });
    const none = await getVendorActivity(KIT, "vendor@business.sg");
    expect(none.ok && none.data.paynow).toBeNull();

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...PAYLOAD, paynow: { uen: 5 } }),
    });
    const bad = await getVendorActivity(KIT, "vendor@business.sg");
    expect(bad.ok && bad.data.paynow).toBeUndefined();
  });

  it("returns ok:false on a 404 (vendor never touched this kit)", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 });

    const result = await getVendorActivity(KIT, "vendor@business.sg");

    expect(result).toEqual({ ok: false, slug: "qkit" });
  });

  it("returns ok:false without fetching when app_url/metrics_secret are missing", async () => {
    global.fetch = vi.fn();

    const result = await getVendorActivity(
      { slug: "stockkit", app_url: null, metrics_secret: null },
      "vendor@business.sg",
    );

    expect(result).toEqual({ ok: false, slug: "stockkit" });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("returns ok:false on a schema mismatch", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ bogus: true }),
    });

    const result = await getVendorActivity(KIT, "vendor@business.sg");

    expect(result).toEqual({ ok: false, slug: "qkit" });
  });

  it("returns ok:false on a network failure", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network down"));

    const result = await getVendorActivity(KIT, "vendor@business.sg");

    expect(result).toEqual({ ok: false, slug: "qkit" });
  });

  it("accepts a printkit computeVendorActivity payload", async () => {
    const PRINTKIT_KIT = {
      slug: "printkit",
      app_url: "https://printkit.test",
      metrics_secret: "s9",
    };
    const printkitPayload = {
      active: true,
      plan: null,
      status: "stuck" as const,
      metrics: [
        { label: "Printers", value: "2" },
        { label: "Print jobs (30d)", value: "40" },
        { label: "Failure rate (30d)", value: "23%" },
      ],
      lastActivityAt: "2026-10-29T11:00:00.000Z",
      incidents: [
        {
          kind: "print_stuck",
          count: 2,
          lastAt: "2026-10-29T11:40:00.000Z",
        },
      ],
      recent: [
        {
          kind: "print_stuck",
          ref: "s2",
          code: "not_confirmed",
          at: "2026-10-29T11:40:00.000Z",
        },
      ],
    };
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => printkitPayload,
    });

    const result = await getVendorActivity(PRINTKIT_KIT, "vendor@business.sg");

    expect(result).toEqual({
      ok: true,
      slug: "printkit",
      data: printkitPayload,
    });
  });
});
