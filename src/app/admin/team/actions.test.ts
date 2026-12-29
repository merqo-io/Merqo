import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireMerqoTeam: vi.fn(),
  findVendorId: vi.fn(),
  addTeamMemberByEmail: vi.fn(),
  removeTeamMember: vi.fn(),
  revalidatePath: vi.fn(),
  insertAudit: vi.fn(),
}));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: mocks.requireMerqoTeam }));
vi.mock("@/lib/entitlements/store", () => ({
  findVendorId: mocks.findVendorId,
}));
vi.mock("@/lib/admin", () => ({
  addTeamMemberByEmail: mocks.addTeamMemberByEmail,
  removeTeamMember: mocks.removeTeamMember,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({ from: () => ({ insert: mocks.insertAudit }) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { addTeamMemberAction, removeTeamMemberAction } from "./actions";

const EMAIL = "new@merqo.io";
// Ids hold letters so case matters. The member's has no RFC version bits,
// which the database accepts.
const ME = "3fa9c2de-7b41-4c8a-9d2f-6e1b0a5c4d3e";
const MEMBER = "b7d4e1fa-2c3b-0a9d-1e8f-5a6b7c8d9e0f";
const NO_ACCOUNT = {
  success: false,
  error: "No Merqo account for that email yet, they must sign in once first.",
};
const ADD_FAILED = {
  success: false,
  error: "Could not add that team member. Try again.",
};
const REMOVE_FAILED = {
  success: false,
  error: "Could not remove that team member. Try again.",
};
const add = (over: { email?: string; reason?: string } = {}) =>
  addTeamMemberAction({ email: EMAIL, reason: "Joined", ...over });
const remove = (over: { userId?: string; reason?: string } = {}) =>
  removeTeamMemberAction({ userId: MEMBER, reason: "Left", ...over });
// Every row the runner appended to the audit log, in order.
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
const throwOnRefresh = () =>
  mocks.revalidatePath.mockImplementation(() => {
    throw new Error("cache");
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.requireMerqoTeam.mockResolvedValue({ user: { id: ME } });
  mocks.findVendorId.mockResolvedValue("new-user-1");
  mocks.addTeamMemberByEmail.mockResolvedValue("new-user-1");
  mocks.removeTeamMember.mockResolvedValue(undefined);
  mocks.insertAudit.mockResolvedValue({ error: null });
  mocks.revalidatePath.mockReset();
});

describe("auth", () => {
  it("stops both actions when the caller is not on the team", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("nope"));

    await expect(add()).rejects.toThrow();
    await expect(remove()).rejects.toThrow();

    expect(mocks.findVendorId).not.toHaveBeenCalled();
    expect(mocks.addTeamMemberByEmail).not.toHaveBeenCalled();
    expect(mocks.removeTeamMember).not.toHaveBeenCalled();
    expect(rows()).toEqual([]);
  });
});

describe("addTeamMemberAction", () => {
  it("logs a started row before the write and a completed one after", async () => {
    mocks.addTeamMemberByEmail.mockImplementation(() => {
      expect(outcomes()).toEqual(["started"]);
      return Promise.resolve("new-user-1");
    });

    expect(await add({ email: " New@Merqo.IO " })).toEqual({ success: true });

    expect(mocks.addTeamMemberByEmail).toHaveBeenCalledWith(EMAIL);
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(rows()[0]).toMatchObject({
      action: "merqo.team.add",
      target_id: "new-user-1",
      detail: { email: EMAIL, reason: "Joined" },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/team");
  });

  it("rejects a bad email before any lookup", async () => {
    expect(await add({ email: "nope" })).toEqual({
      success: false,
      error: "Enter a valid email address.",
    });
    expect(mocks.findVendorId).not.toHaveBeenCalled();
    expect(rows()).toEqual([]);
  });

  it("logs nothing about an address with no account", async () => {
    mocks.findVendorId.mockResolvedValue(null);

    expect(await add()).toEqual(NO_ACCOUNT);

    expect(mocks.addTeamMemberByEmail).not.toHaveBeenCalled();
    expect(rows()).toEqual([]);
  });

  it("says so when the account is gone by the time of the write", async () => {
    mocks.addTeamMemberByEmail.mockResolvedValue(null);

    expect(await add()).toEqual(NO_ACCOUNT);
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("needs a reason", async () => {
    expect(await add({ reason: "  " })).toEqual({
      success: false,
      error: "Enter a reason for this action.",
    });
    expect(mocks.addTeamMemberByEmail).not.toHaveBeenCalled();
    expect(rows()).toEqual([]);
  });

  it("does not call the store when the started row cannot be saved", async () => {
    mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });

    expect((await add()).success).toBe(false);
    expect(mocks.addTeamMemberByEmail).not.toHaveBeenCalled();
  });

  it("reports a lookup that throws, without the email in the log", async () => {
    mocks.findVendorId.mockRejectedValue(new Error("db"));

    expect(await add()).toEqual(ADD_FAILED);

    expect(rows()).toEqual([]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      EMAIL,
    );
  });

  it("reports a write that throws", async () => {
    mocks.addTeamMemberByEmail.mockRejectedValue(new Error("db"));

    expect(await add()).toEqual(ADD_FAILED);

    expect(outcomes()).toEqual(["started", "failed"]);
    // The change may have been saved before the throw.
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/team");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      EMAIL,
    );
  });

  it("keeps the failure when the refresh after a failed write throws", async () => {
    mocks.addTeamMemberByEmail.mockRejectedValue(new Error("db"));
    throwOnRefresh();

    expect(await add()).toEqual(ADD_FAILED);
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("stays a success when the refresh after the write throws", async () => {
    throwOnRefresh();

    expect(await add()).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });
});

describe("removeTeamMemberAction", () => {
  it("logs a started row before the write and a completed one after", async () => {
    mocks.removeTeamMember.mockImplementation(() => {
      expect(outcomes()).toEqual(["started"]);
      return Promise.resolve();
    });

    expect(await remove()).toEqual({ success: true });

    expect(mocks.removeTeamMember).toHaveBeenCalledWith(MEMBER);
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(rows()[0]).toMatchObject({
      action: "merqo.team.remove",
      target_id: MEMBER,
      detail: { reason: "Left" },
    });
    expect(rows()[0].detail).not.toHaveProperty("email");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/team");
  });

  it.each([
    [{ userId: "" }, "Missing member reference."],
    [{ userId: "member-1" }, "Missing member reference."],
    [{ userId: `${MEMBER} ` }, "Missing member reference."],
    [{ userId: ME }, "You can't remove yourself."],
    [{ userId: ME.toUpperCase() }, "You can't remove yourself."],
    [{ reason: "" }, "Enter a reason for this action."],
  ])("refuses %o before any write", async (over, error) => {
    expect(await remove(over)).toEqual({ success: false, error });
    expect(mocks.removeTeamMember).not.toHaveBeenCalled();
    expect(rows()).toEqual([]);
  });

  it("knows its own id whatever case the session holds it in", async () => {
    mocks.requireMerqoTeam.mockResolvedValue({
      user: { id: ME.toUpperCase() },
    });

    expect(await remove({ userId: ME })).toEqual({
      success: false,
      error: "You can't remove yourself.",
    });
    expect(mocks.removeTeamMember).not.toHaveBeenCalled();
    expect(rows()).toEqual([]);
  });

  it("removes and logs an upper-case id in lower case", async () => {
    expect(await remove({ userId: MEMBER.toUpperCase() })).toEqual({
      success: true,
    });

    expect(mocks.removeTeamMember).toHaveBeenCalledWith(MEMBER);
    expect(rows().map((r) => r.target_id)).toEqual([MEMBER, MEMBER]);
  });

  it("does not call the store when the started row cannot be saved", async () => {
    mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });

    expect((await remove()).success).toBe(false);
    expect(mocks.removeTeamMember).not.toHaveBeenCalled();
  });

  it("reports a write that throws", async () => {
    mocks.removeTeamMember.mockRejectedValue(new Error("db"));

    expect(await remove()).toEqual(REMOVE_FAILED);
    expect(outcomes()).toEqual(["started", "failed"]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/team");
  });

  it("keeps the failure when the refresh after a failed write throws", async () => {
    mocks.removeTeamMember.mockRejectedValue(new Error("db"));
    throwOnRefresh();

    expect(await remove()).toEqual(REMOVE_FAILED);
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("stays a success when the refresh after the write throws", async () => {
    throwOnRefresh();

    expect(await remove()).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });
});
