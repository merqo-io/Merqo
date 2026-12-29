import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireMerqoTeam: vi.fn(),
  insertAudit: vi.fn(),
  revalidatePath: vi.fn(),
  closeRequest: vi.fn(),
}));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: mocks.requireMerqoTeam }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({ from: () => ({ insert: mocks.insertAudit }) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/subscription-requests", () => ({
  closeRequest: mocks.closeRequest,
}));

import { declineRequestAction } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const FAILED = {
  success: false,
  error: "Couldn't decline that request. Try again.",
};
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireMerqoTeam.mockResolvedValue({ user: { id: "admin-1" } });
  mocks.insertAudit.mockResolvedValue({ error: null });
  mocks.revalidatePath.mockReset();
  mocks.closeRequest.mockResolvedValue(true);
});

describe("declineRequestAction", () => {
  it("declines and records it", async () => {
    expect(await declineRequestAction({ requestId: ID })).toEqual({
      success: true,
    });
    expect(mocks.closeRequest).toHaveBeenCalledWith(ID, "declined", "admin-1");
    expect(mocks.insertAudit).toHaveBeenCalledTimes(1);
    expect(mocks.insertAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        admin_id: "admin-1",
        action: "merqo.subscription-request.decline",
        target_id: ID,
      }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/requests");
  });

  it("refuses without the team check, before any write", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("not team"));
    await expect(declineRequestAction({ requestId: ID })).rejects.toThrow(
      "not team",
    );
    expect(mocks.closeRequest).not.toHaveBeenCalled();
  });

  it("rejects a bad id and an already closed request without logging", async () => {
    expect(await declineRequestAction({ requestId: "nope" })).toEqual({
      success: false,
      error: "Pick a request.",
    });
    mocks.closeRequest.mockResolvedValue(false);
    expect(await declineRequestAction({ requestId: ID })).toEqual({
      success: false,
      error: "That request is already closed.",
    });
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("reports a failed write without logging it", async () => {
    quiet();
    mocks.closeRequest.mockRejectedValue(new Error("db down"));
    expect(await declineRequestAction({ requestId: ID })).toEqual(FAILED);
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("stays a success when the record or refresh fails after the write", async () => {
    quiet();
    mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("no cache");
    });
    expect(await declineRequestAction({ requestId: ID })).toEqual({
      success: true,
    });
  });
});
