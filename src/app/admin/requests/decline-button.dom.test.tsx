// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";

const actions = vi.hoisted(() => ({ declineRequestAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("./actions", () => actions);

import { DeclineButton } from "./decline-button";

const button = (
  <DeclineButton
    requestId="req-1"
    email="v@x.com"
    kind="upgrade"
    planSlug="qkit"
  />
);

async function openByTouch() {
  await userEvent.pointer({
    keys: "[TouchA]",
    target: screen.getByRole("button", { name: "Decline request" }),
  });
  return screen.findByRole("alertdialog");
}

const press = (dialog: HTMLElement, name: string) =>
  userEvent.click(within(dialog).getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  actions.declineRequestAction.mockResolvedValue({ success: true });
});

describe("DeclineButton", () => {
  it("names the vendor and request, and does nothing until confirmed", async () => {
    render(button);
    expect(screen.getByRole("button", { name: "Decline request" })).toHaveClass(
      "min-h-11",
    );
    const dialog = await openByTouch();
    expect(dialog).toHaveTextContent(
      "Decline the upgrade request from v@x.com?",
    );
    expect(dialog).toHaveTextContent("Their request names Pro.");
    expect(dialog).toHaveTextContent("does not change their plan");
    expect(within(dialog).queryByLabelText("Reason")).toBeNull();
    await press(dialog, "Keep request");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(actions.declineRequestAction).not.toHaveBeenCalled();
  });

  it("declines once confirmed", async () => {
    render(button);
    await press(await openByTouch(), "Decline");
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(actions.declineRequestAction).toHaveBeenCalledWith({
      requestId: "req-1",
    });
  });

  it("keeps a refusal on screen after the row leaves the page", async () => {
    actions.declineRequestAction.mockResolvedValue({
      success: false,
      error: "That request is already closed.",
    });
    const { rerender } = render(button);
    await press(await openByTouch(), "Decline");
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "That request is already closed.",
      ),
    );
    rerender(<></>);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows a refusal in the dialog", async () => {
    actions.declineRequestAction.mockResolvedValue({
      success: false,
      error: "That request is already closed.",
    });
    render(button);
    await press(await openByTouch(), "Decline");
    expect(
      await screen.findByText("That request is already closed."),
    ).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
