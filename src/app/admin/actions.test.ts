import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  updateMock,
  eqMock,
  insertMock,
  createServiceClientMock,
  requireMerqoTeamMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  updateMock: vi.fn(),
  eqMock: vi.fn(),
  insertMock: vi.fn(),
  createServiceClientMock: vi.fn(),
  requireMerqoTeamMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: createServiceClientMock,
}));
vi.mock("@/lib/team", () => ({
  requireMerqoTeam: requireMerqoTeamMock,
}));
vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

import { resolveSupportMessageAction } from "./actions";

const ID = "6f1c2f0e-6c36-4f57-9d8a-0b6f3f2f4a10";

describe("resolveSupportMessageAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireMerqoTeamMock.mockResolvedValue({ user: { id: "u1" } });
    eqMock.mockResolvedValue({ error: null });
    insertMock.mockResolvedValue({ error: null });
    updateMock.mockReturnValue({ eq: eqMock });
    createServiceClientMock.mockResolvedValue({
      from: (table: string) =>
        table === "admin_audit"
          ? { insert: insertMock }
          : { update: updateMock },
    });
  });

  it("resolves a message and writes one audit row through the runner", async () => {
    expect(await resolveSupportMessageAction(ID)).toEqual({ success: true });
    expect(updateMock).toHaveBeenCalledWith({ status: "resolved" });
    expect(eqMock).toHaveBeenCalledWith("id", ID);
    expect(insertMock).toHaveBeenCalledTimes(1);
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        admin_id: "u1",
        action: "merqo.support.resolve",
        target_id: ID,
      }),
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/admin");
  });

  it("writes no audit row when the update fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    eqMock.mockResolvedValue({ error: { message: "boom" } });

    expect(await resolveSupportMessageAction(ID)).toEqual({
      success: false,
      error: "Could not resolve",
    });
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("refuses a malformed id before any service client", async () => {
    expect((await resolveSupportMessageAction("msg-1")).success).toBe(false);
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("refuses a non-team user before any service client", async () => {
    requireMerqoTeamMock.mockRejectedValue(new Error("not team"));

    await expect(resolveSupportMessageAction(ID)).rejects.toThrow("not team");
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });
});
