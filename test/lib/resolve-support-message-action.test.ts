import { describe, it, expect, vi, afterEach } from "vitest";

const { requireMerqoTeamMock, eqMock, updateMock, fromMock, insertMock } =
  vi.hoisted(() => {
    const eqMock = vi.fn();
    const updateMock = vi.fn(() => ({ eq: eqMock }));
    const insertMock = vi.fn(async () => ({ error: null }));
    const fromMock = vi.fn(() => ({ update: updateMock, insert: insertMock }));
    const requireMerqoTeamMock = vi.fn();
    return {
      requireMerqoTeamMock,
      eqMock,
      updateMock,
      fromMock,
      insertMock,
    };
  });

vi.mock("@/lib/team", () => ({ requireMerqoTeam: requireMerqoTeamMock }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({ from: fromMock }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { resolveSupportMessageAction } from "@/app/admin/actions";

const ID = "6f1c2f0e-6c36-4f57-9d8a-0b6f3f2f4a10";

afterEach(() => vi.clearAllMocks());

describe("resolveSupportMessageAction", () => {
  it("requires team membership before touching the database", async () => {
    requireMerqoTeamMock.mockRejectedValue(new Error("not team"));
    await expect(resolveSupportMessageAction(ID)).rejects.toThrow();
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("updates the message status to resolved on success", async () => {
    requireMerqoTeamMock.mockResolvedValue({ user: { id: "u1" } });
    eqMock.mockResolvedValue({ error: null });
    const res = await resolveSupportMessageAction(ID);
    expect(fromMock).toHaveBeenCalledWith("support_messages");
    expect(updateMock).toHaveBeenCalledWith({ status: "resolved" });
    expect(eqMock).toHaveBeenCalledWith("id", ID);
    expect(res).toEqual({ success: true });
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        admin_id: "u1",
        action: "merqo.support.resolve",
        target_id: ID,
      }),
    );
  });

  it("returns a friendly error when the update fails", async () => {
    requireMerqoTeamMock.mockResolvedValue({ user: { id: "u1" } });
    eqMock.mockResolvedValue({ error: { message: "db down" } });
    const res = await resolveSupportMessageAction(ID);
    expect(res).toEqual({ success: false, error: "Could not resolve" });
    expect(insertMock).not.toHaveBeenCalled();
  });
});
