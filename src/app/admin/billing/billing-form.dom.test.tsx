// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  finishClosing,
  holdDialogsWhileClosing,
} from "../../../../test/closing-dialog";

const mocks = vi.hoisted(() => ({
  action: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("./actions", () => ({ setBillingOpensAtAction: mocks.action }));
vi.mock("sonner", () => ({
  toast: { success: mocks.success, error: mocks.error },
}));

import { BillingOpenForm } from "./billing-form";

type User = ReturnType<typeof userEvent.setup>;
const tap = (user: User, target: Element) =>
  user.pointer({ keys: "[TouchA]", target });
const button = (name: string) => screen.getByRole("button", { name });
const dialog = () => screen.getByRole("alertdialog");
const inDialog = (name: string) =>
  within(dialog()).getByRole("button", { name });
const field = () => screen.getByLabelText("Billing opens on");

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  mocks.action.mockResolvedValue({ success: true });
});

describe("Save date", () => {
  it("cannot be opened without a date, and says why", () => {
    render(<BillingOpenForm current={null} />);

    expect(button("Save date")).toBeDisabled();
    expect(field()).toHaveAccessibleDescription("Pick a date to save it.");
    expect(screen.getByText("Pick a date to save it.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Clear date" })).toBeNull();
  });

  it("names the date, and opening or cancelling writes nothing", async () => {
    const user = userEvent.setup();
    render(<BillingOpenForm current="2026-12-01" />);

    await tap(user, button("Save date"));
    expect(dialog()).toHaveTextContent(
      "Billing opens on 1 Dec 2026. The founder offer's closing date becomes 30 Jan 2027, 60 days later; it also closes once every founder spot is taken. This is recorded in the activity log.",
    );
    await tap(user, inDialog("Cancel"));

    expect(mocks.action).not.toHaveBeenCalled();
    expect(button("Save date").className).toContain("min-h-11");
  });

  it("saves the typed date on confirm by touch, once", async () => {
    holdDialogsWhileClosing();
    const user = userEvent.setup();
    render(<BillingOpenForm current={null} />);
    await user.type(field(), "2026-12-01");

    await tap(user, button("Save date"));
    await tap(user, inDialog("Save date"));
    await waitFor(() => expect(mocks.success).toHaveBeenCalled());
    await tap(user, inDialog("Save date"));
    finishClosing();

    expect(mocks.action).toHaveBeenCalledExactlyOnceWith({
      date: "2026-12-01",
    });
    expect(mocks.success).toHaveBeenCalledWith("Billing open date saved");
  });

  it("toasts a refusal and keeps the date", async () => {
    mocks.action.mockResolvedValue({ success: false, error: "nope" });
    const user = userEvent.setup();
    render(<BillingOpenForm current="2026-12-01" />);

    await tap(user, button("Save date"));
    await tap(user, inDialog("Save date"));

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith("nope"));
    expect(field()).toHaveValue("2026-12-01");
  });
});

describe("Clear date", () => {
  it("says what clearing does, and cancelling writes nothing", async () => {
    const user = userEvent.setup();
    render(<BillingOpenForm current="2026-12-01" />);

    await tap(user, button("Clear date"));
    expect(dialog()).toHaveTextContent(
      "The founder offer then has no closing date, so it is open whenever founder spots are left. This is recorded in the activity log.",
    );
    await tap(user, inDialog("Cancel"));

    expect(mocks.action).not.toHaveBeenCalled();
    expect(button("Clear date").className).toContain("min-h-11");
  });

  it("clears on confirm by touch and empties the field", async () => {
    const user = userEvent.setup();
    render(<BillingOpenForm current="2026-12-01" />);

    await tap(user, button("Clear date"));
    await tap(user, inDialog("Clear date"));

    await waitFor(() => expect(field()).toHaveValue(""));
    expect(mocks.action).toHaveBeenCalledExactlyOnceWith({ date: null });
    expect(mocks.success).toHaveBeenCalledWith("Billing open date cleared");
  });
});
