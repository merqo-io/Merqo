import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
  claimSelect: vi.fn(),
  release: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: mocks.createServiceClient,
}));

import {
  claimTrialReminder,
  loadTrialCandidates,
  loadTrialsDueReminder,
  loadVendorTrial,
  markTrialChecked,
  overrideTrial,
  releaseTrialReminder,
  setTrialUen,
  startTrial,
} from "./trial-store";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createServiceClient.mockResolvedValue({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }),
      upsert: mocks.upsert,
      update: (vals: unknown) => ({
        eq: (col: string, id: string) =>
          Object.assign(mocks.release(vals, col, id), {
            is: () => ({ select: mocks.claimSelect }),
          }),
      }),
    }),
    rpc: mocks.rpc,
  });
});

describe("loadVendorTrial", () => {
  it("maps a row", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: {
        id: "t1",
        status: "active",
        started_at: "s",
        ends_at: "e",
        first_order_at: "f",
        paynow_uen: "U",
        override_reason: null,
      },
      error: null,
    });
    expect(await loadVendorTrial("v1")).toEqual({
      id: "t1",
      status: "active",
      startedAt: "s",
      endsAt: "e",
      firstOrderAt: "f",
      paynowUen: "U",
      overrideReason: null,
    });
  });

  it("returns null when there is no row", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await loadVendorTrial("v1")).toBeNull();
  });

  it("throws on a read error", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: null,
      error: { message: "x" },
    });
    await expect(loadVendorTrial("v1")).rejects.toThrow("trial read: x");
  });
});

describe("rpc wrappers", () => {
  it("startTrial returns the status", async () => {
    mocks.rpc.mockResolvedValue({ data: "active", error: null });
    const status = await startTrial({
      vendorId: "v",
      emailNormalized: "a@b.c",
      firstOrderAt: "2026-01-01T00:00:00Z",
      paynowUen: null,
      paynowMobile: "91234567",
    });
    expect(status).toBe("active");
    expect(mocks.rpc).toHaveBeenCalledWith("start_trial", {
      p_vendor_id: "v",
      p_email: "a@b.c",
      p_first_order_at: "2026-01-01T00:00:00Z",
      p_paynow_uen: null,
      p_paynow_mobile: "91234567",
    });
  });

  it("startTrial throws on error", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(
      startTrial({
        vendorId: "v",
        emailNormalized: "a",
        firstOrderAt: "f",
        paynowUen: null,
        paynowMobile: null,
      }),
    ).rejects.toThrow("trial start: boom");
  });

  it("setTrialUen returns the status or null", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: "blocked", error: null });
    expect(await setTrialUen("v", "U1")).toBe("blocked");
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await setTrialUen("v", "U1")).toBeNull();
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "e" } });
    await expect(setTrialUen("v", "U1")).rejects.toThrow("trial uen: e");
  });

  it("overrideTrial passes the reason and surfaces errors", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: "overridden", error: null });
    const input = {
      vendorId: "v",
      emailNormalized: "a",
      adminId: "adm",
      reason: "why",
      paynowUen: null,
    };
    expect(await overrideTrial(input)).toBe("overridden");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "override_trial",
      expect.objectContaining({ p_reason: "why", p_admin: "adm" }),
    );
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "e" } });
    await expect(overrideTrial(input)).rejects.toThrow("trial override: e");
  });

  it("loadTrialCandidates maps rows and handles empty data", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: [{ vendor_id: "v1", email: "a@b.c" }],
      error: null,
    });
    expect(await loadTrialCandidates(25)).toEqual([
      { vendorId: "v1", email: "a@b.c" },
    ]);
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await loadTrialCandidates(25)).toEqual([]);
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "e" } });
    await expect(loadTrialCandidates(25)).rejects.toThrow(
      "trial candidates: e",
    );
  });
});

describe("markTrialChecked", () => {
  it("upserts and swallows a failure", async () => {
    mocks.upsert.mockResolvedValueOnce({ error: null });
    await markTrialChecked("v1");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.upsert.mockResolvedValueOnce({ error: { message: "e" } });
    await markTrialChecked("v1");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("trial reminder store", () => {
  it("loadTrialsDueReminder maps rows and passes the window", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: [
        { trial_id: "t1", email: "a@b.sg", ends_at: "2027-01-03T00:00:00Z" },
      ],
      error: null,
    });
    const from = new Date("2027-01-01T00:00:00Z");
    const to = new Date("2027-01-03T00:00:00Z");
    expect(await loadTrialsDueReminder(from, to)).toEqual([
      { trialId: "t1", email: "a@b.sg", endsAt: "2027-01-03T00:00:00Z" },
    ]);
    expect(mocks.rpc).toHaveBeenCalledWith("trials_due_reminder", {
      p_from: from.toISOString(),
      p_to: to.toISOString(),
    });
  });

  it("claimTrialReminder is true only when a row was updated", async () => {
    mocks.release.mockReturnValue(Promise.resolve());
    mocks.claimSelect.mockResolvedValueOnce({
      data: [{ id: "t1" }],
      error: null,
    });
    expect(await claimTrialReminder("t1")).toBe(true);
    mocks.claimSelect.mockResolvedValueOnce({ data: [], error: null });
    expect(await claimTrialReminder("t1")).toBe(false);
  });

  it("claimTrialReminder throws on error", async () => {
    mocks.release.mockReturnValue(Promise.resolve());
    mocks.claimSelect.mockResolvedValueOnce({
      data: null,
      error: { message: "e" },
    });
    await expect(claimTrialReminder("t1")).rejects.toThrow(
      "trial reminder claim: e",
    );
  });

  it("releaseTrialReminder clears the claim and throws on error", async () => {
    mocks.release.mockReturnValueOnce(Promise.resolve({ error: null }));
    await releaseTrialReminder("t1");
    expect(mocks.release).toHaveBeenCalledWith(
      { reminder_sent_at: null },
      "id",
      "t1",
    );
    mocks.release.mockReturnValueOnce(
      Promise.resolve({ error: { message: "e" } }),
    );
    await expect(releaseTrialReminder("t1")).rejects.toThrow(
      "trial reminder release: e",
    );
  });
});
