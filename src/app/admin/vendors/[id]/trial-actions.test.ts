import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireMerqoTeam: vi.fn(),
  insertAudit: vi.fn(),
  revalidatePath: vi.fn(),
  findVendorId: vi.fn(),
  loadVendorTrial: vi.fn(),
  setTrialUen: vi.fn(),
  overrideTrial: vi.fn(),
  checkFirstOrderAndStart: vi.fn(),
  syncVendorEntitlements: vi.fn(),
}));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: mocks.requireMerqoTeam }));
vi.mock("@/lib/admin", () => ({ recordAudit: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({ from: () => ({ insert: mocks.insertAudit }) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/entitlements/store", () => {
  class FounderCapError extends Error {}
  class FounderClosedError extends Error {}
  return {
    FounderCapError,
    FounderClosedError,
    findVendorId: mocks.findVendorId,
  };
});
vi.mock("@/lib/plan-orders/store", () => ({ eventPassExists: vi.fn() }));
vi.mock("@/lib/subscription-requests", () => ({
  closeRequest: vi.fn(),
  getPendingRequest: vi.fn(),
}));
vi.mock("@/lib/entitlements/trial-store", () => ({
  loadVendorTrial: mocks.loadVendorTrial,
  setTrialUen: mocks.setTrialUen,
  overrideTrial: mocks.overrideTrial,
}));
vi.mock("@/lib/entitlements/trial-start", () => ({
  checkFirstOrderAndStart: mocks.checkFirstOrderAndStart,
}));
vi.mock("@/lib/entitlements/push", () => ({
  syncVendorEntitlements: mocks.syncVendorEntitlements,
}));

import {
  checkFirstOrderAction,
  overrideTrialAction,
  setTrialUenAction,
} from "./trial-actions";

const email = "Vendor@Business.sg";
const vendor = { id: "vendor-1", email: "vendor@business.sg" };
const GENERIC = "Could not save that. Try again.";
const MAY_HAVE_STARTED =
  "The trial may have started. Check the trial before overriding again.";
const NOT_RECORDED =
  "Could not record this action, so it was not run. Try again.";
const NO_ACCOUNT = "That vendor has no merqo account yet.";
const SHORT_REASON = "Give a reason of at least 3 characters.";
const BAD_UEN = "Enter 8 to 12 letters or digits.";

const rows = () =>
  mocks.insertAudit.mock.calls.map(
    ([row]) =>
      row as {
        action: string;
        target_id: string | null;
        detail: Record<string, unknown>;
      },
  );
const outcomes = () => rows().map((r) => r.detail.outcome);
const trialRow = (over: Record<string, unknown> = {}) => ({
  id: "t1",
  status: "ended",
  startedAt: "2026-01-01T00:00:00Z",
  endsAt: "2026-01-31T00:00:00Z",
  firstOrderAt: null,
  paynowUen: null,
  overrideReason: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.revalidatePath.mockReset();
  mocks.requireMerqoTeam.mockResolvedValue({ user: { id: "admin-1" } });
  mocks.insertAudit.mockResolvedValue({ error: null });
  mocks.findVendorId.mockResolvedValue("vendor-1");
  mocks.loadVendorTrial.mockResolvedValue(null);
  mocks.setTrialUen.mockResolvedValue("active");
  mocks.overrideTrial.mockResolvedValue("overridden");
  mocks.syncVendorEntitlements.mockResolvedValue([]);
  mocks.checkFirstOrderAndStart.mockResolvedValue({
    kind: "started",
    status: "active",
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const throwOnRefresh = () =>
  mocks.revalidatePath.mockImplementation(() => {
    throw new Error("refresh");
  });

const all = [
  {
    name: "checkFirstOrderAction",
    run: () => checkFirstOrderAction({ email }),
    store: mocks.checkFirstOrderAndStart,
  },
  {
    name: "setTrialUenAction",
    run: () => setTrialUenAction({ email, paynowUen: "201912345A" }),
    store: mocks.setTrialUen,
  },
  {
    name: "overrideTrialAction",
    run: () => overrideTrialAction({ email, reason: "verified" }),
    store: mocks.overrideTrial,
  },
];

describe.each(all)("$name", ({ run, store }) => {
  it("refuses a caller who is not on the team before any write", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("redirect"));

    await expect(run()).rejects.toThrow("redirect");

    expect(store).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("refuses an email with no account", async () => {
    mocks.findVendorId.mockResolvedValue(null);

    expect(await run()).toEqual({ success: false, error: NO_ACCOUNT });

    expect(store).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("reports a failed lookup without writing", async () => {
    mocks.findVendorId.mockRejectedValue(new Error("down"));

    expect(await run()).toEqual({ success: false, error: GENERIC });

    expect(store).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("stays a success when the refresh after the write throws", async () => {
    throwOnRefresh();

    expect(await run()).toMatchObject({ success: true });

    expect(outcomes()).not.toContain("failed");
  });
});

describe("checkFirstOrderAction", () => {
  const run = () => checkFirstOrderAction({ email });

  it("names the UEN when only the UEN is bad", async () => {
    expect(await checkFirstOrderAction({ email, paynowUen: "ab" })).toEqual({
      success: false,
      error: "Enter 8 to 12 letters or digits.",
    });
    expect(mocks.checkFirstOrderAndStart).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("names the email when the email is bad too", async () => {
    expect(
      await checkFirstOrderAction({ email: "nope", paynowUen: "ab" }),
    ).toEqual({ success: false, error: "Enter a valid email." });
  });

  it("logs one row against the vendor after the check", async () => {
    expect(await run()).toEqual({ success: true, message: "Trial recorded." });

    expect(mocks.checkFirstOrderAndStart).toHaveBeenCalledWith(vendor, null);
    expect(rows()).toEqual([
      expect.objectContaining({
        action: "merqo.trial.check-first-order",
        target_id: "vendor-1",
        detail: { email: vendor.email },
      }),
    ]);
  });

  it.each([
    [{ kind: "no_order" }, "No first order yet."],
    [
      { kind: "started", status: "blocked" },
      "A trial was already used for this email or PayNow/UEN.",
    ],
  ])("reports %o as done", async (result, message) => {
    mocks.checkFirstOrderAndStart.mockResolvedValue(result);

    expect(await run()).toEqual({ success: true, message });
    expect(rows()).toHaveLength(1);
  });

  it.each([
    [
      { kind: "unavailable" },
      "QKit did not report a first order date. Try again later.",
    ],
    [
      { kind: "started", status: "ineligible" },
      "This vendor has had a paid plan, so no trial applies.",
    ],
  ])("does not log the refusal %o", async (result, error) => {
    mocks.checkFirstOrderAndStart.mockResolvedValue(result);

    expect(await run()).toEqual({ success: false, error });
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("reports a thrown check and logs nothing", async () => {
    mocks.checkFirstOrderAndStart.mockRejectedValue(new Error("boom"));

    expect(await run()).toEqual({ success: false, error: GENERIC });
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });
});

describe("setTrialUenAction", () => {
  const run = () => setTrialUenAction({ email, paynowUen: " 2019 12345a " });

  it("saves the normalised UEN between a started and a completed row", async () => {
    mocks.setTrialUen.mockImplementation(async () => {
      expect(outcomes()).toEqual(["started"]);
      return "active";
    });

    expect(await run()).toEqual({
      success: true,
      message: "PayNow/UEN saved.",
    });

    expect(mocks.setTrialUen).toHaveBeenCalledWith("vendor-1", "201912345A");
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(rows()[0]).toMatchObject({
      action: "merqo.trial.set-uen",
      target_id: "vendor-1",
      detail: { email: vendor.email },
    });
    expect(mocks.syncVendorEntitlements).not.toHaveBeenCalled();
  });

  it("syncs the kits when the trial is blocked", async () => {
    mocks.setTrialUen.mockResolvedValue("blocked");

    expect(await run()).toEqual({
      success: true,
      message:
        "Another trial already used their email, PayNow/UEN or PayNow mobile, so this trial is blocked.",
    });
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledWith(vendor);
  });

  it("stays a success when the sync after the write throws", async () => {
    mocks.setTrialUen.mockResolvedValue("blocked");
    mocks.syncVendorEntitlements.mockRejectedValue(new Error("sync"));

    expect(await run()).toMatchObject({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });

  it("rejects a bad UEN before any write", async () => {
    expect(await setTrialUenAction({ email, paynowUen: "abc" })).toEqual({
      success: false,
      error: BAD_UEN,
    });
    expect(mocks.setTrialUen).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("does not call the store when the started row cannot be saved", async () => {
    mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });

    expect(await run()).toEqual({ success: false, error: NOT_RECORDED });
    expect(mocks.setTrialUen).not.toHaveBeenCalled();
  });

  it("logs a failed row when there is no trial", async () => {
    mocks.setTrialUen.mockResolvedValue(null);

    expect(await run()).toEqual({
      success: false,
      error: "No trial yet. Use Check first order with the UEN filled in.",
    });
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("asks to try again when the write throws and was not saved", async () => {
    mocks.loadVendorTrial.mockResolvedValue(trialRow({ status: "active" }));
    mocks.setTrialUen.mockRejectedValue(new Error("boom"));

    expect(await run()).toEqual({ success: false, error: GENERIC });
    expect(outcomes()).toEqual(["started", "failed"]);
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledWith(vendor);
  });

  it("treats a write that threw after saving as saved", async () => {
    mocks.loadVendorTrial
      .mockResolvedValueOnce(trialRow({ status: "active" }))
      .mockResolvedValueOnce(
        trialRow({ status: "blocked", paynowUen: "201912345A" }),
      );
    mocks.setTrialUen.mockRejectedValue(new Error("lost response"));

    expect(await run()).toMatchObject({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledWith(vendor);
  });

  it("says a trial blocked before the save stays blocked", async () => {
    mocks.loadVendorTrial.mockResolvedValue(trialRow({ status: "blocked" }));
    mocks.setTrialUen.mockResolvedValue("blocked");

    expect(await run()).toEqual({
      success: true,
      message: "PayNow/UEN saved. The trial stays blocked.",
    });
    expect(outcomes()).toEqual(["started", "completed"]);
  });

  it("takes a newly blocked trial as proof when the number was unchanged", async () => {
    const saved = { paynowUen: "201912345A" };
    mocks.loadVendorTrial
      .mockResolvedValueOnce(trialRow({ status: "active", ...saved }))
      .mockResolvedValueOnce(trialRow({ status: "blocked", ...saved }));
    mocks.setTrialUen.mockRejectedValue(new Error("lost response"));

    expect(await run()).toEqual({
      success: true,
      message:
        "Another trial already used their email, PayNow/UEN or PayNow mobile, so this trial is blocked.",
    });
    expect(outcomes()).toEqual(["started", "completed"]);
  });

  it("does not take an unchanged number as proof of the write", async () => {
    mocks.loadVendorTrial.mockResolvedValue(
      trialRow({ status: "active", paynowUen: "201912345A" }),
    );
    mocks.setTrialUen.mockRejectedValue(new Error("boom"));

    expect(await run()).toEqual({ success: false, error: GENERIC });
  });

  it("writes nothing when the trial cannot be read first", async () => {
    mocks.loadVendorTrial.mockRejectedValue(new Error("down"));

    expect(await run()).toEqual({ success: false, error: GENERIC });
    expect(mocks.setTrialUen).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });
});

describe("overrideTrialAction", () => {
  const run = () => overrideTrialAction({ email, reason: "  verified  " });

  it("passes one reason to the log and the store", async () => {
    mocks.overrideTrial.mockImplementation(async () => {
      expect(outcomes()).toEqual(["started"]);
      return "overridden";
    });

    expect(await run()).toEqual({ success: true });

    expect(mocks.overrideTrial).toHaveBeenCalledWith({
      vendorId: "vendor-1",
      emailNormalized: "vendor@business.sg",
      adminId: "admin-1",
      reason: "verified",
      paynowUen: null,
    });
    expect(rows()[0]).toMatchObject({
      action: "merqo.trial.override",
      target_id: "vendor-1",
      detail: { email: vendor.email, reason: "verified" },
    });
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledWith(vendor);
  });

  it.each(["", "  ab  "])(
    "refuses the reason %o before any write",
    async (reason) => {
      expect(await overrideTrialAction({ email, reason })).toEqual({
        success: false,
        error: SHORT_REASON,
      });
      expect(mocks.overrideTrial).not.toHaveBeenCalled();
      expect(mocks.insertAudit).not.toHaveBeenCalled();
    },
  );

  it("names the UEN, not the reason, when the UEN is bad", async () => {
    expect(
      await overrideTrialAction({ email, reason: "verified", paynowUen: "1" }),
    ).toEqual({ success: false, error: BAD_UEN });
    expect(mocks.overrideTrial).not.toHaveBeenCalled();
  });

  it("does not call the store when the started row cannot be saved", async () => {
    mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });

    expect(await run()).toEqual({ success: false, error: NOT_RECORDED });
    expect(mocks.overrideTrial).not.toHaveBeenCalled();
  });

  it.each(["active", "overridden"])(
    "refuses a running %s trial without calling the store",
    async (status) => {
      mocks.loadVendorTrial.mockResolvedValue(
        trialRow({ status, endsAt: "2099-01-01T00:00:00Z" }),
      );

      expect(await run()).toEqual({
        success: false,
        error: "A trial is already running, so nothing changed.",
      });
      expect(mocks.overrideTrial).not.toHaveBeenCalled();
      expect(mocks.insertAudit).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).toHaveBeenCalledWith(
        "/admin/vendors/vendor-1",
      );
    },
  );

  it("refuses when the store left a running trial alone", async () => {
    mocks.overrideTrial.mockResolvedValue("active");

    expect(await run()).toEqual({
      success: false,
      error: "A trial is already running, so nothing changed.",
    });
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("stays a success when the sync after the write throws", async () => {
    mocks.syncVendorEntitlements.mockRejectedValue(new Error("sync"));

    expect(await run()).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });

  it.each([
    ["there is still no trial", null],
    ["the trial is as it was", trialRow()],
  ])("asks to try again when it threw and %s", async (_name, row) => {
    mocks.loadVendorTrial.mockResolvedValue(row);
    mocks.overrideTrial.mockRejectedValue(new Error("boom"));

    expect(await run()).toEqual({ success: false, error: GENERIC });
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("treats a write that threw after saving as saved", async () => {
    mocks.loadVendorTrial
      .mockResolvedValueOnce(trialRow())
      .mockResolvedValueOnce(
        trialRow({
          status: "overridden",
          startedAt: "2026-12-29T00:00:00Z",
          overrideReason: "verified",
        }),
      );
    mocks.overrideTrial.mockRejectedValue(new Error("lost response"));

    expect(await run()).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledWith(vendor);
  });

  it.each([
    [
      "was restarted with another reason",
      () =>
        Promise.resolve(
          trialRow({
            status: "overridden",
            startedAt: "2026-12-29T00:00:00Z",
            overrideReason: "someone else",
          }),
        ),
    ],
    ["cannot be read back", () => Promise.reject(new Error("down"))],
    [
      "changed in another way",
      () => Promise.resolve(trialRow({ status: "blocked" })),
    ],
  ])("says the trial may have started when it %s", async (_name, after) => {
    mocks.loadVendorTrial
      .mockResolvedValueOnce(trialRow())
      .mockImplementationOnce(after);
    mocks.overrideTrial.mockRejectedValue(new Error("boom"));

    expect(await run()).toEqual({ success: false, error: MAY_HAVE_STARTED });
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledWith(vendor);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/vendors/vendor-1",
    );
  });
});
