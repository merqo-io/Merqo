import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reconcile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/entitlements/reconcile", () => ({
  reconcileEntitlements: reconcile,
}));

import { GET, maxDuration } from "./route";

const call = (authorization?: string) =>
  GET(
    new Request("https://merqo.test/api/cron/entitlements", {
      headers: authorization ? { authorization } : {},
    }),
  );

describe("GET /api/cron/entitlements", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    reconcile.mockReset();
    reconcile.mockResolvedValue({
      checked: 2,
      pushed: 1,
      failed: 0,
      remaining: 0,
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([undefined, "Bearer nope", "s3cret"])(
    "refuses the authorization header %s",
    async (header) => {
      expect((await call(header)).status).toBe(401);
      expect(reconcile).not.toHaveBeenCalled();
    },
  );

  it("refuses everything when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
  });

  it("returns the run summary, on a budget below maxDuration", async () => {
    const res = await call("Bearer s3cret");
    expect(await res.json()).toEqual({
      checked: 2,
      pushed: 1,
      failed: 0,
      remaining: 0,
    });
    const [{ budgetMs }] = reconcile.mock.calls[0];
    expect(budgetMs).toBeLessThan(maxDuration * 1000);
  });

  it.each([
    ["warn", { failed: 0, skipped: 0, remaining: 0 }],
    ["error", { failed: 1, skipped: 0, remaining: 0 }],
    ["error", { failed: 0, skipped: 2, remaining: 0 }],
    ["error", { failed: 0, skipped: 0, remaining: 3 }],
  ] as const)(
    "logs the counts with console.%s for %o",
    async (level, extra) => {
      const log = vi.spyOn(console, level).mockImplementation(() => {});
      const summary = { checked: 3, pushed: 1, unknown: 1, ...extra };
      reconcile.mockResolvedValue(summary);
      await call("Bearer s3cret");
      expect(log).toHaveBeenCalledWith(
        "entitlements cron finished",
        JSON.stringify(summary),
      );
      log.mockRestore();
    },
  );

  it("answers 500 when the run cannot start", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    reconcile.mockRejectedValue(new Error("db down"));
    expect((await call("Bearer s3cret")).status).toBe(500);
    log.mockRestore();
  });
});
