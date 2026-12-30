// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";

const actions = vi.hoisted(() => ({
  checkFirstOrderAction: vi.fn(),
  overrideTrialAction: vi.fn(),
  setTrialUenAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("./trial-actions", () => actions);

import { TrialControls } from "./trial-controls";

beforeEach(() => {
  vi.clearAllMocks();
  actions.checkFirstOrderAction.mockResolvedValue({
    success: true,
    message: "Trial recorded.",
  });
  actions.setTrialUenAction.mockResolvedValue({
    success: true,
    message: "PayNow/UEN saved.",
  });
  actions.overrideTrialAction.mockResolvedValue({ success: true });
});

function renderControls(paynowUen: string | null, canOverride = true) {
  render(
    <TrialControls
      email="a@b.co"
      paynowUen={paynowUen}
      canOverride={canOverride}
    />,
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const inDialog = (name: string) =>
  within(screen.getByRole("alertdialog")).getByRole("button", { name });
const tap = (user: ReturnType<typeof userEvent.setup>, target: Element) =>
  user.pointer({ keys: "[TouchA]", target });

describe("Check first order", () => {
  it("runs at once, without a UEN when the field is blank", async () => {
    renderControls(null);
    await tap(userEvent.setup(), button("Check first order"));
    await waitFor(() =>
      expect(actions.checkFirstOrderAction).toHaveBeenCalledWith({
        email: "a@b.co",
        paynowUen: undefined,
      }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("Trial recorded.");
    expect(button("Check first order").className).toContain("min-h-11");
  });

  it("shows the error when the check fails", async () => {
    actions.checkFirstOrderAction.mockResolvedValue({
      success: false,
      error: "nope",
    });
    renderControls("201912345A");
    await userEvent.click(button("Check first order"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("nope"));
    expect(actions.checkFirstOrderAction).toHaveBeenCalledWith({
      email: "a@b.co",
      paynowUen: "201912345A",
    });
  });
});

describe("Save and re-check", () => {
  it("cannot be opened with a blank number", () => {
    renderControls(null);
    expect(button("Save and re-check")).toBeDisabled();
  });

  it.each(["ab", "2019-12345A"])(
    "cannot be opened with %o, and says why",
    (typed) => {
      renderControls(typed);
      expect(button("Save and re-check")).toBeDisabled();
      expect(button("Override and start trial")).toBeDisabled();
      expect(button("Check first order")).toBeDisabled();
      expect(screen.getByLabelText("PayNow / UEN")).toHaveAccessibleDescription(
        "Enter 8 to 12 letters or digits to save, or clear the field to check or override without one.",
      );
    },
  );

  it("says what a blank field needs, and leaves override open", () => {
    renderControls(null);
    expect(
      screen.getByText("Enter 8 to 12 letters or digits to save."),
    ).toBeVisible();
    expect(button("Override and start trial")).toBeEnabled();
  });

  it("shows no hint for a valid number", async () => {
    renderControls("2019 12345a");
    expect(screen.queryByText(/letters or digits/)).toBeNull();
    expect(button("Override and start trial")).toBeEnabled();
  });

  it("states what saving does", async () => {
    renderControls("201912345A");
    await userEvent.click(button("Save and re-check"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "Saves 201912345A on their trial. With no trial, nothing is saved. An Active trial is blocked, ending its Pro access, if another account's trial used their email, this number or their PayNow mobile. Paid plans are not affected. This is recorded in the activity log.",
    );
  });

  it("names the vendor and number, and opening or cancelling writes nothing", async () => {
    const user = userEvent.setup();
    renderControls("2019 12345a");

    await tap(user, button("Save and re-check"));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Save PayNow/UEN for a@b.co?");
    expect(dialog).toHaveTextContent("201912345A");
    await tap(user, inDialog("Cancel"));

    expect(actions.setTrialUenAction).not.toHaveBeenCalled();
    expect(button("Save and re-check").className).toContain("min-h-11");
  });

  it("saves on confirm and reports the result", async () => {
    const user = userEvent.setup();
    renderControls("201912345A");
    await tap(user, button("Save and re-check"));
    await tap(user, inDialog("Save PayNow/UEN"));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("PayNow/UEN saved."),
    );
    expect(actions.setTrialUenAction).toHaveBeenCalledWith({
      email: "a@b.co",
      paynowUen: "201912345A",
    });
  });

  it("toasts a refusal", async () => {
    actions.setTrialUenAction.mockResolvedValue({
      success: false,
      error: "bad",
    });
    renderControls("201912345A");
    await userEvent.click(button("Save and re-check"));
    await userEvent.click(inDialog("Save PayNow/UEN"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("bad"));
  });
});

describe("Override and start trial", () => {
  it("is hidden while a trial is running", () => {
    renderControls(null, false);
    expect(
      screen.queryByRole("button", { name: "Override and start trial" }),
    ).toBeNull();
  });

  it("asks for the reason once, in the dialog", async () => {
    const user = userEvent.setup();
    renderControls(null);
    expect(screen.queryByLabelText("Override reason")).toBeNull();

    await tap(user, button("Override and start trial"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "Start a Pro trial for a@b.co?",
    );
    expect(inDialog("Start trial")).toBeDisabled();
    await tap(user, inDialog("Cancel"));

    expect(actions.overrideTrialAction).not.toHaveBeenCalled();
    expect(button("Override and start trial").className).toContain("min-h-11");
  });

  it("states what starting does, with and without a number", async () => {
    const user = userEvent.setup();
    renderControls("201912345A");
    await user.click(button("Override and start trial"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "Starts a 30-day Pro trial now, skipping the first-order, already-used and paid-before checks. A running trial is left unchanged. While a subscription gives them access, the trial adds nothing and its days still run. PayNow/UEN 201912345A is saved on it. Your reason, at least 3 characters, is saved with the trial and in the activity log.",
    );
    await user.click(inDialog("Cancel"));
    await user.clear(screen.getByLabelText("PayNow / UEN"));
    await user.click(button("Override and start trial"));
    expect(screen.getByRole("alertdialog")).not.toHaveTextContent(
      "is saved on it",
    );
  });

  it("starts the trial with the dialog's reason by touch", async () => {
    const user = userEvent.setup();
    renderControls(null);
    await tap(user, button("Override and start trial"));
    await user.type(screen.getByLabelText("Reason"), "vendor verified");
    await tap(user, inDialog("Start trial"));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Trial started"),
    );
    expect(actions.overrideTrialAction).toHaveBeenCalledWith({
      email: "a@b.co",
      reason: "vendor verified",
      paynowUen: undefined,
    });
  });

  it("keeps a refusal in the dialog and toasts it", async () => {
    actions.overrideTrialAction.mockResolvedValue({
      success: false,
      error: "no",
    });
    renderControls(null);
    await userEvent.click(button("Override and start trial"));
    await userEvent.type(screen.getByLabelText("Reason"), "abc");
    await userEvent.click(inDialog("Start trial"));
    expect(await screen.findByText("no")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("no");
  });
});
