import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireMerqoTeam: vi.fn(),
  setBillingOpensAt: vi.fn(),
  revalidatePath: vi.fn(),
  insertAudit: vi.fn(),
}));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: mocks.requireMerqoTeam }));
vi.mock("@/lib/entitlements/billing-config", () => ({
  setBillingOpensAt: mocks.setBillingOpensAt,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({ from: () => ({ insert: mocks.insertAudit }) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { setBillingOpensAtAction } from "./actions";

const GENERIC = { success: false, error: "Could not save that. Try again." };
const ISO = "2026-11-30T16:00:00.000Z";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.requireMerqoTeam.mockResolvedValue({ user: { id: "admin-1" } });
  mocks.setBillingOpensAt.mockResolvedValue(undefined);
  mocks.insertAudit.mockResolvedValue({ error: null });
  mocks.revalidatePath.mockReset();
});

describe("setBillingOpensAtAction", () => {
  it("refuses a caller who is not on the team before any write", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("nope"));

    await expect(
      setBillingOpensAtAction({ date: "2026-12-01" }),
    ).rejects.toThrow();

    expect(mocks.setBillingOpensAt).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("saves a Singapore midnight, logs it and revalidates both pages", async () => {
    expect(await setBillingOpensAtAction({ date: "2026-12-01" })).toEqual({
      success: true,
    });

    expect(mocks.setBillingOpensAt).toHaveBeenCalledWith(ISO);
    expect(mocks.insertAudit).toHaveBeenCalledExactlyOnceWith({
      admin_id: "admin-1",
      action: "merqo.billing.set-opens-at",
      target_id: null,
      detail: { billing_opens_at: ISO },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/billing");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/waitlist");
  });

  it("clears the date with null", async () => {
    expect(await setBillingOpensAtAction({ date: null })).toEqual({
      success: true,
    });
    expect(mocks.setBillingOpensAt).toHaveBeenCalledWith(null);
    expect(mocks.insertAudit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ detail: { billing_opens_at: null } }),
    );
  });

  it("rejects a malformed or impossible date", async () => {
    for (const date of ["12/01/2026", "2026-13-45", "2026-02-31", ""]) {
      expect(await setBillingOpensAtAction({ date })).toEqual({
        success: false,
        error: "Pick a valid date.",
      });
    }
    expect(mocks.setBillingOpensAt).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("reports a thrown write and logs nothing", async () => {
    mocks.setBillingOpensAt.mockRejectedValue(new Error("db"));

    expect(await setBillingOpensAtAction({ date: "2026-12-01" })).toEqual(
      GENERIC,
    );
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("stays a success when the refresh after the write throws", async () => {
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("cache");
    });

    expect(await setBillingOpensAtAction({ date: "2026-12-01" })).toEqual({
      success: true,
    });
    expect(mocks.insertAudit).toHaveBeenCalledTimes(1);
  });

  it("stays a success when the log fails after the write", async () => {
    mocks.insertAudit.mockRejectedValue(new Error("audit down"));

    expect(await setBillingOpensAtAction({ date: "2026-12-01" })).toEqual({
      success: true,
    });
  });
});
