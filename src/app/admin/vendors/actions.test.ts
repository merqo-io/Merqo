import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  requireMerqoTeam: vi.fn(),
  grantKit: vi.fn(),
  revokeKit: vi.fn(),
  insertAudit: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: mocks.requireMerqoTeam }));
vi.mock("@/lib/admin", () => ({
  grantKit: mocks.grantKit,
  revokeKit: mocks.revokeKit,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({ from: () => ({ insert: mocks.insertAudit }) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { grantKitAction, revokeKitAction } from "./actions";

const NOT_RECORDED =
  "Could not record this action, so it was not run. Try again.";

function formData(email: string, slug: string, reason?: string) {
  const fd = new FormData();
  fd.set("email", email);
  fd.set("slug", slug);
  if (reason !== undefined) fd.set("reason", reason);
  return fd;
}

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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.revalidatePath.mockReset();
  mocks.requireMerqoTeam.mockResolvedValue({ user: { id: "admin-1" } });
  mocks.insertAudit.mockResolvedValue({ error: null });
  mocks.grantKit.mockResolvedValue(undefined);
  mocks.revokeKit.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const cases = [
  {
    name: "grantKitAction",
    run: grantKitAction,
    store: mocks.grantKit,
    action: "merqo.kit-access.grant",
    error: "Could not grant access. Try again.",
    reason: undefined,
  },
  {
    name: "revokeKitAction",
    run: revokeKitAction,
    store: mocks.revokeKit,
    action: "merqo.kit-access.revoke",
    error: "Could not revoke access. Try again.",
    reason: "asked to leave",
  },
];

describe.each(cases)("$name", ({ run, store, action, error, reason }) => {
  const valid = () => formData("Vendor@Business.sg", "qkit", reason);

  it("writes a started row, then the store, then a completed row", async () => {
    store.mockImplementation(async () =>
      expect(outcomes()).toEqual(["started"]),
    );

    expect(await run(valid())).toEqual({ success: true });

    expect(store).toHaveBeenCalledWith("vendor@business.sg", "qkit");
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(rows()[0]).toMatchObject({
      action,
      target_id: null,
      detail: {
        email: "vendor@business.sg",
        slug: "qkit",
        ...(reason ? { reason } : {}),
      },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/vendors");
  });

  it("refuses a caller who is not on the team before any write", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("redirect"));

    await expect(run(valid())).rejects.toThrow("redirect");

    expect(store).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("rejects invalid input before any write", async () => {
    expect(await run(formData("not-an-email", "qkit", reason))).toEqual({
      success: false,
      error: "Enter a valid email and kit.",
    });
    expect(store).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("does not call the store when the started row cannot be saved", async () => {
    mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });

    expect(await run(valid())).toEqual({ success: false, error: NOT_RECORDED });

    expect(store).not.toHaveBeenCalled();
  });

  it("reports a failed write and logs it as failed", async () => {
    store.mockRejectedValue(new Error("boom"));

    expect(await run(valid())).toEqual({ success: false, error });

    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("stays a success when the refresh after the write throws", async () => {
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("refresh");
    });

    expect(await run(valid())).toEqual({ success: true });

    expect(outcomes()).toEqual(["started", "completed"]);
  });
});

it("does not revoke without a reason", async () => {
  expect(await revokeKitAction(formData("v@b.sg", "qkit"))).toEqual({
    success: false,
    error: "Enter a reason for this action.",
  });
  expect(mocks.revokeKit).not.toHaveBeenCalled();
  expect(mocks.insertAudit).not.toHaveBeenCalled();
});
