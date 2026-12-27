import { describe, it, expect, vi, beforeEach } from "vitest";

const { redirectMock, requireMerqoTeamMock } = vi.hoisted(() => ({
  redirectMock: vi.fn(),
  requireMerqoTeamMock: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: requireMerqoTeamMock }));

import AdminHealthRedirect from "./page";

describe("AdminHealthRedirect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireMerqoTeamMock.mockResolvedValue(undefined);
  });

  it("sends /admin/health to /admin/products", async () => {
    await AdminHealthRedirect();
    expect(redirectMock).toHaveBeenCalledWith("/admin/products");
  });

  it("refuses a non-team user", async () => {
    requireMerqoTeamMock.mockRejectedValue(new Error("not team"));
    await expect(AdminHealthRedirect()).rejects.toThrow("not team");
    expect(redirectMock).not.toHaveBeenCalled();
  });
});
