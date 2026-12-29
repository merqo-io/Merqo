// @vitest-environment jsdom
import AdminActivityLogPage, { metadata } from "./page";
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

const { requireMerqoTeamMock, listActivityMock } = vi.hoisted(() => ({
  requireMerqoTeamMock: vi.fn(),
  listActivityMock: vi.fn(),
}));

vi.mock("@/lib/team", () => ({
  requireMerqoTeam: requireMerqoTeamMock,
}));

vi.mock("@/lib/admin-activity", () => ({
  listActivity: listActivityMock,
}));

const ENTRY = {
  id: "a1",
  actor: "team@merqo.io",
  action: "merqo.kit-access.grant",
  target: "shop@vendor.sg",
  detail: "Kit: qkit",
  reason: null,
  outcome: null,
  createdAt: "2026-08-01T00:00:00Z",
};

async function show(params: Record<string, string> = {}) {
  render(await AdminActivityLogPage({ searchParams: Promise.resolve(params) }));
}

const toggle = () => screen.getByRole("link", { name: /^Hide view events/ });

describe("AdminActivityLogPage", () => {
  beforeEach(() => {
    requireMerqoTeamMock.mockReset().mockResolvedValue(undefined);
    listActivityMock.mockReset().mockResolvedValue({ rows: [], total: 0 });
  });

  it("renders rows with a plain action label", async () => {
    listActivityMock.mockResolvedValue({ rows: [ENTRY], total: 1 });

    await show();

    expect(screen.getAllByText("Grant kit access").length).toBeGreaterThan(1);
    expect(screen.getByText("team@merqo.io")).toBeInTheDocument();
    expect(metadata.title).toBe("Activity");
  });

  it("hides view events by default", async () => {
    await show();

    expect(listActivityMock).toHaveBeenCalledWith(expect.anything(), {
      hideViews: true,
    });
    expect(toggle()).toHaveAccessibleName("Hide view events, on");
    expect(toggle()).toHaveAttribute("href", "/admin/activity?views=show");
  });

  it("keeps shown view events across the pager, filters and clear link", async () => {
    listActivityMock.mockResolvedValue({ rows: [ENTRY], total: 120 });

    await show({ views: "show", action: "merqo.kit-access.grant", page: "2" });

    expect(listActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "merqo.kit-access.grant", page: 2 }),
      { hideViews: false },
    );
    expect(toggle()).toHaveAttribute(
      "href",
      "/admin/activity?action=merqo.kit-access.grant",
    );
    expect(screen.getByRole("link", { name: /next/i })).toHaveAttribute(
      "href",
      "/admin/activity?action=merqo.kit-access.grant&page=3&views=show",
    );
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/admin/activity?views=show",
    );
    expect(document.querySelector('input[name="views"]')).toHaveValue("show");
  });

  it("says view events are shown when filtering for them", async () => {
    await show({ action: "view_vendor" });

    expect(toggle()).toHaveAccessibleName("Hide view events, off");
    expect(toggle()).toHaveAttribute("href", "/admin/activity");
  });

  it("offers one choice for resolving a support message", async () => {
    listActivityMock.mockResolvedValue({ rows: [ENTRY], total: 1 });

    await show();

    expect(
      screen.getByRole("option", { name: "Resolve support message" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "Resolved support message" }),
    ).not.toBeInTheDocument();
  });

  it("shows the shared failed state", async () => {
    listActivityMock.mockResolvedValue(null);

    await show();

    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("gates on team membership before reading audit rows", async () => {
    requireMerqoTeamMock.mockRejectedValue(new Error("redirect"));

    await expect(show()).rejects.toThrow("redirect");
    expect(listActivityMock).not.toHaveBeenCalled();
  });
});
