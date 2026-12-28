// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

const { requireMerqoTeamMock, listTeamMembersMock } = vi.hoisted(() => ({
  requireMerqoTeamMock: vi.fn(),
  listTeamMembersMock: vi.fn(),
}));

vi.mock("@/lib/team", () => ({ requireMerqoTeam: requireMerqoTeamMock }));
vi.mock("@/lib/admin", () => ({ listTeamMembers: listTeamMembersMock }));
vi.mock("./add-team-form", () => ({ AddTeamForm: () => null }));
vi.mock("./remove-member", () => ({ RemoveMember: () => null }));

import { ADMIN_MAIN } from "@merqo/ui";
import TeamPage, { metadata } from "./page";

describe("TeamPage", () => {
  it("renders the shared header", async () => {
    requireMerqoTeamMock.mockResolvedValue({ user: { id: "u1" } });
    listTeamMembersMock.mockResolvedValue([]);

    render(await TeamPage());

    expect(metadata.title).toBe("Team");
    expect(screen.getByText("Admin")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Team" }),
    ).toBeInTheDocument();
  });

  it("lists members in a grid on the shared admin width", async () => {
    requireMerqoTeamMock.mockResolvedValue({ user: { id: "u1" } });
    listTeamMembersMock.mockResolvedValue([
      { user_id: "u1", email: "a-very-long-address@example.test" },
    ]);

    render(await TeamPage());

    expect(screen.getByRole("main")).toHaveClass(...ADMIN_MAIN.split(" "));
    expect(screen.getByRole("list")).toHaveClass(
      "grid",
      "grid-cols-1",
      "md:grid-cols-2",
      "xl:grid-cols-3",
    );
    expect(screen.getByText("a-very-long-address@example.test")).toHaveClass(
      "min-w-0",
      "break-words",
    );
  });
});
