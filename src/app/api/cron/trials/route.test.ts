import { beforeEach, describe, expect, it, vi } from "vitest";

const runTrialSweep = vi.hoisted(() => vi.fn());
vi.mock("@/lib/entitlements/trial-start", () => ({ runTrialSweep }));
const closeLapsedCancellations = vi.hoisted(() => vi.fn());
vi.mock("@/lib/entitlements/subscription-close", () => ({
  closeLapsedCancellations,
}));
const runTrialReminders = vi.hoisted(() => vi.fn());
vi.mock("@/lib/entitlements/trial-reminder", () => ({ runTrialReminders }));
const runRenewalReminders = vi.hoisted(() => vi.fn());
vi.mock("@/lib/entitlements/renewal-reminder", () => ({
  runRenewalReminders,
}));

import { GET } from "./route";

const call = (authorization?: string) =>
  GET(
    new Request("https://merqo.test/api/cron/trials", {
      headers: authorization ? { authorization } : {},
    }),
  );

describe("GET /api/cron/trials", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubEnv("CRON_SECRET", "s3cret");
    runTrialSweep.mockResolvedValue({ checked: 2, started: 1 });
    runTrialReminders.mockResolvedValue({ due: 1, sent: 1, failed: 0 });
    closeLapsedCancellations.mockResolvedValue(3);
    runRenewalReminders.mockResolvedValue({ due: 2, sent: 2, failed: 0 });
  });

  it("rejects a request with no bearer token", async () => {
    expect((await call()).status).toBe(401);
    expect(runTrialSweep).not.toHaveBeenCalled();
  });

  it("rejects the wrong secret", async () => {
    expect((await call("Bearer nope")).status).toBe(401);
    expect(runTrialSweep).not.toHaveBeenCalled();
  });

  it("rejects everything when CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect(runTrialSweep).not.toHaveBeenCalled();
  });

  it("runs the sweep for the right secret", async () => {
    const res = await call("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      checked: 2,
      started: 1,
      canceledAtPeriodEnd: 3,
      reminders: { due: 1, sent: 1, failed: 0 },
      renewalReminders: { due: 2, sent: 2, failed: 0 },
    });
  });

  it("still returns the sweep and reminders when closing cancellations throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    closeLapsedCancellations.mockRejectedValue(new Error("boom"));
    const res = await call("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      canceledAtPeriodEnd: null,
      reminders: { due: 1 },
    });
  });

  it("still returns the sweep when reminders throw", async () => {
    runTrialReminders.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await call("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      started: 1,
      reminders: { error: "Reminders failed" },
    });
  });

  it("still returns the sweep when renewal reminders throw", async () => {
    runRenewalReminders.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await call("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      reminders: { due: 1 },
      renewalReminders: { error: "Reminders failed" },
    });
  });

  it("logs one summary line for a clean run", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const body = await (await call("Bearer s3cret")).json();
    expect(warn.mock.calls).toEqual([
      ["trials cron finished", JSON.stringify(body)],
    ]);
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    [
      "a vendor the sweep could not check",
      () => runTrialSweep.mockResolvedValue({ checked: 1, unavailable: 1 }),
    ],
    [
      "cancellations not closed",
      () => closeLapsedCancellations.mockRejectedValue(new Error("boom")),
    ],
    [
      "a reminder run that threw",
      () => runTrialReminders.mockRejectedValue(new Error("boom")),
    ],
    [
      "a failed send",
      () =>
        runRenewalReminders.mockResolvedValue({ due: 1, sent: 0, failed: 1 }),
    ],
    [
      "skipped reminders",
      () =>
        runRenewalReminders.mockResolvedValue({
          due: 0,
          sent: 0,
          failed: 0,
          skipped: "email_not_configured",
        }),
    ],
  ])("logs the summary as an error for %s", async (_name, arrange) => {
    arrange();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const body = await (await call("Bearer s3cret")).json();
    expect(
      error.mock.calls.filter(([m]) => m === "trials cron finished"),
    ).toEqual([["trials cron finished", JSON.stringify(body)]]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("reports a failed sweep as 500", async () => {
    runTrialSweep.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await call("Bearer s3cret")).status).toBe(500);
  });
});
