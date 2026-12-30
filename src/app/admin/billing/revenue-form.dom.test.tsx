// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({
  action: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("./payment-actions", () => ({ setRevenueCapAction: mocks.action }));
vi.mock("sonner", () => ({
  toast: { success: mocks.success, error: mocks.error },
}));

import { RevenueCapForm } from "./revenue-form";

type User = ReturnType<typeof userEvent.setup>;
const tap = (user: User, target: Element) =>
  user.pointer({ keys: "[TouchA]", target });
const button = (name: string) => screen.getByRole("button", { name });
const dialog = () => screen.getByRole("alertdialog");
const inDialog = (name: string) =>
  within(dialog()).getByRole("button", { name });
const capField = () => screen.getByLabelText("Cap (S$)");
const startField = () => screen.getByLabelText(/^Counting from/);
const giveReason = (user: User) =>
  user.type(within(dialog()).getByLabelText("Reason"), "Threshold");

const form = (capDollars = "", windowStart: string | null = null) =>
  render(
    <RevenueCapForm
      capDollars={capDollars}
      windowStart={windowStart}
      defaultWindowStart="2026-01-01"
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.action.mockResolvedValue({ success: true });
});

describe("Save", () => {
  it.each(["0", "1.234", "abc", "99999999999"])(
    "cannot be opened with a cap of %o, and says why",
    (cap) => {
      form(cap);

      expect(button("Save")).toBeDisabled();
      expect(capField()).toHaveAccessibleDescription(
        "Enter a cap above 0 with up to 2 decimals, or leave it empty for no cap.",
      );
    },
  );

  it("names the cap and window start, and needs a reason", async () => {
    const user = userEvent.setup();
    form("1234.5", "2026-02-01");

    await tap(user, button("Save"));
    expect(dialog()).toHaveTextContent(
      "Saves a cap of S$1,234.50, counting payments from 1 Feb 2026. It changes the figures on this page and blocks no payments. Your reason is saved with this action in the activity log.",
    );
    expect(inDialog("Save cap settings")).toBeDisabled();
    await tap(user, inDialog("Cancel"));

    expect(mocks.action).not.toHaveBeenCalled();
    expect(button("Save").className).toContain("min-h-11");
  });

  it("names a blank cap and start for what they save", async () => {
    const user = userEvent.setup();
    form();

    await tap(user, button("Save"));

    expect(dialog()).toHaveTextContent(
      "Saves no cap, counting payments from 1 Jan 2026 (the default while Counting from is empty).",
    );
  });

  it("saves the typed values with the reason on confirm by touch", async () => {
    const user = userEvent.setup();
    form();
    await user.type(capField(), " 500 ");
    await user.type(startField(), "2026-03-01");

    await tap(user, button("Save"));
    await giveReason(user);
    await tap(user, inDialog("Save cap settings"));

    await waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith("Revenue settings saved"),
    );
    expect(mocks.action).toHaveBeenCalledExactlyOnceWith({
      cap: "500",
      windowStart: "2026-03-01",
      reason: "Threshold",
    });
  });

  it("toasts a refusal and keeps the cap", async () => {
    mocks.action.mockResolvedValue({ success: false, error: "nope" });
    const user = userEvent.setup();
    form("500");

    await tap(user, button("Save"));
    await giveReason(user);
    await tap(user, inDialog("Save cap settings"));

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith("nope"));
    expect(capField()).toHaveValue("500");
  });
});

describe("Clear cap", () => {
  it("says the start in the form is saved too, and cancels cleanly", async () => {
    const user = userEvent.setup();
    form("500", "2026-02-01");

    await tap(user, button("Clear cap"));
    expect(dialog()).toHaveTextContent(
      "Saves no cap, so revenue is measured against none. Counting from is saved too, as 1 Feb 2026, even if you have not saved that change. Your reason is saved with this action in the activity log.",
    );
    expect(inDialog("Clear cap")).toBeDisabled();
    await tap(user, inDialog("Cancel"));

    expect(mocks.action).not.toHaveBeenCalled();
    expect(button("Clear cap").className).toContain("min-h-11");
  });

  it("says a blank start is saved as blank", async () => {
    const user = userEvent.setup();
    form("500");

    await tap(user, button("Clear cap"));

    expect(dialog()).toHaveTextContent(
      "Counting from is saved too, as empty (the default, 1 January each year), even if you have not saved that change.",
    );
  });

  it("clears the cap with the unsaved start, then empties the cap", async () => {
    const user = userEvent.setup();
    form("500");
    await user.type(startField(), "2026-03-01");

    await tap(user, button("Clear cap"));
    await giveReason(user);
    await tap(user, inDialog("Clear cap"));

    await waitFor(() => expect(capField()).toHaveValue(""));
    expect(mocks.action).toHaveBeenCalledExactlyOnceWith({
      cap: "",
      windowStart: "2026-03-01",
      reason: "Threshold",
    });
  });
});
