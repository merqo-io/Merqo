// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Hero } from "./hero";

describe("Hero", () => {
  it("sends a signed-out visitor to /login", () => {
    render(<Hero />);
    expect(screen.getByRole("link", { name: /get started/i })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("sends a signed-in vendor through /post-login, not straight to /admin", () => {
    render(<Hero authed />);
    expect(
      screen.getByRole("link", { name: /go to dashboard/i }),
    ).toHaveAttribute("href", "/post-login");
  });
});

describe("Hero kit switcher", () => {
  it("server-renders qkit as Piloting", () => {
    render(<Hero />);
    expect(screen.getByRole("button", { name: "Take orders" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByRole("group", { name: "Selected kit" }),
    ).toHaveTextContent("Piloting");
  });

  it("switches to an in-build kit by touch and shows In build", async () => {
    const user = userEvent.setup();
    render(<Hero />);
    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("button", { name: "Get paid" }),
    });
    expect(screen.getByRole("button", { name: "Get paid" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const panel = screen.getByRole("group", { name: "Selected kit" });
    expect(panel).toHaveTextContent("paykit");
    expect(panel).toHaveTextContent("In build");
    expect(panel).not.toHaveTextContent("Piloting");
  });

  it("has no trust strip", () => {
    render(<Hero />);
    expect(screen.queryByText("No hardware")).toBeNull();
  });
});

describe("KitSwitcher announcements", () => {
  it("is silent on mount and announces the kit after a selection", async () => {
    const user = userEvent.setup();
    render(<Hero />);
    const group = screen.getByRole("group", { name: "Selected kit" });
    const region = group.parentElement?.querySelector('[role="status"]');
    expect(region).toHaveTextContent("");
    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("button", { name: "Take orders" }),
    });
    expect(region).toHaveTextContent("Take orders");
  });
});
