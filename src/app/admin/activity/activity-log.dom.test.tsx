// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { ActivityLog } from "./activity-log";

const entries = Array.from({ length: 30 }, (_, i) => ({
  id: String(i),
  actor: `admin${i + 1}@merqo.io`,
  action: "grant_kit_access",
  createdAt: "2026-12-01T00:00:00Z",
}));

describe("ActivityLog filter", () => {
  it("hides view events by default and shows them when unticked", () => {
    render(
      <ActivityLog
        entries={[
          ...entries.slice(0, 2).map((e) => ({ ...e, action: "view_vendor" })),
          {
            id: "g",
            actor: "granter@merqo.io",
            action: "confirm_plan_order",
            createdAt: "2026-12-01T00:00:00Z",
          },
        ]}
      />,
    );
    expect(screen.getByText("Confirmed plan order")).toBeInTheDocument();
    expect(screen.queryByText("Viewed vendor")).toBeNull();
    fireEvent.click(screen.getByLabelText("Hide view events"));
    expect(screen.getAllByText("Viewed vendor").length).toBeGreaterThan(0);
  });
});

describe("ActivityLog paging", () => {
  it("shows 25 entries and pages to the rest", () => {
    render(<ActivityLog entries={entries} />);
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(screen.queryByText("admin26@merqo.io")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("admin26@merqo.io")).toBeInTheDocument();
  });
});
