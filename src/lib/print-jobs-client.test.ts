import { describe, it, expect, vi, afterEach } from "vitest";
import { getPrintJobs } from "./print-jobs-client";

const kit = {
  slug: "printkit",
  app_url: "https://print.example.com",
  metrics_secret: "s3cret",
};

const payload = {
  jobs: [
    {
      id: "j1",
      vendorEmail: "a@b.sg",
      status: "queued",
      sourceKit: "qkit",
      sourceRef: "order-1",
      locationLabel: null,
      locationRef: "loc-1",
      printerName: null,
      failureReason: null,
      createdAt: "2026-12-10T10:00:00Z",
      sentAt: null,
      printedAt: null,
      requeuedAt: null,
    },
  ],
  counts: { queued: 1, sent: 0, printed: 0, failed: 0 },
  generatedAt: "2026-12-10T10:01:00Z",
};

function mockFetch(res: Response) {
  const fn = vi.fn().mockResolvedValue(res);
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("getPrintJobs", () => {
  it("returns validated data with bearer auth", async () => {
    const fn = mockFetch(Response.json(payload));
    const r = await getPrintJobs(kit);
    expect(r).toEqual({ ok: true, data: payload });
    const init = fn.mock.calls[0][1] as RequestInit;
    expect(init.headers).toEqual({ Authorization: "Bearer s3cret" });
  });

  it("passes filters as query params", async () => {
    const fn = mockFetch(Response.json(payload));
    await getPrintJobs(kit, { status: "failed", email: "a@b.sg", limit: 50 });
    const url = fn.mock.calls[0][0] as URL;
    expect(url.pathname).toBe("/api/merqo/print-jobs");
    expect(url.searchParams.get("status")).toBe("failed");
    expect(url.searchParams.get("email")).toBe("a@b.sg");
    expect(url.searchParams.get("limit")).toBe("50");
  });

  it("reports a 503", async () => {
    mockFetch(new Response("{}", { status: 503 }));
    const r = await getPrintJobs(kit);
    expect(r).toEqual({ ok: false, reason: "PrintKit responded 503" });
  });

  it("maps 404 to a not_found result", async () => {
    mockFetch(new Response("{}", { status: 404 }));
    expect(await getPrintJobs(kit)).toEqual({
      ok: false,
      kind: "not_found",
      reason: "No vendor found for that email",
    });
  });

  it("gives 400 and 401 clear reasons", async () => {
    mockFetch(new Response("{}", { status: 400 }));
    expect(await getPrintJobs(kit)).toEqual({
      ok: false,
      reason: "Invalid filter",
    });
    mockFetch(new Response("{}", { status: 401 }));
    const r = await getPrintJobs(kit);
    expect(r.ok === false && r.reason).toMatch(/check metrics_secret/);
  });

  it("rejects a bad shape", async () => {
    mockFetch(Response.json({ jobs: [{ id: 1 }] }));
    const r = await getPrintJobs(kit);
    expect(r.ok).toBe(false);
  });

  it("fails without calling when config is missing", async () => {
    const fn = mockFetch(Response.json(payload));
    expect((await getPrintJobs({ ...kit, metrics_secret: null })).ok).toBe(
      false,
    );
    expect((await getPrintJobs(null)).ok).toBe(false);
    expect(fn).not.toHaveBeenCalled();
  });
});
