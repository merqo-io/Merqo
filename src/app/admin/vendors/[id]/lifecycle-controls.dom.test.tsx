// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";

const actions = vi.hoisted(() => ({
  pauseSubscriptionAction: vi.fn(),
  endPauseAction: vi.fn(),
  changePlanAction: vi.fn(),
  clearScheduledPlanAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("./lifecycle-actions", () => actions);

import {
  finishClosing,
  holdDialogsWhileClosing,
} from "../../../../../test/closing-dialog";
import {
  ChangePlanForm,
  ClearScheduledButton,
  EndPauseButton,
  PauseSubscriptionForm,
} from "./lifecycle-controls";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  actions.pauseSubscriptionAction.mockResolvedValue({ success: true });
  actions.endPauseAction.mockResolvedValue({ success: true });
  actions.clearScheduledPlanAction.mockResolvedValue({ success: true });
});

// Opens the dialog behind a trigger by touch.
async function openDialog(trigger: string) {
  await userEvent.pointer({
    keys: "[TouchA]",
    target: screen.getByRole("button", { name: trigger }),
  });
  return screen.findByRole("alertdialog");
}

const press = (dialog: HTMLElement, name: string) =>
  userEvent.click(within(dialog).getByRole("button", { name }));

describe("PauseSubscriptionForm", () => {
  const form = () => {
    render(
      <PauseSubscriptionForm
        email="a@b.co"
        subscriptionId="s1"
        today="2026-11-10"
      />,
    );
  };
  const setEnd = (value: string) =>
    fireEvent.change(screen.getByLabelText("Back on"), { target: { value } });

  it("needs an end date after the start, then a reason", async () => {
    form();
    const button = screen.getByRole("button", { name: "Pause" });
    expect(button).toBeDisabled();
    setEnd("2026-11-10");
    expect(button).toBeDisabled();
    setEnd("2026-11-20");
    const dialog = await openDialog("Pause");
    expect(dialog).toHaveTextContent(
      "a@b.co is paused from 10 Nov 2026 and back on 20 Nov 2026.",
    );
    expect(dialog).toHaveTextContent("kits drop to Free");
    const confirm = within(dialog).getByRole("button", { name: "Pause" });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText("Reason"), "away");
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(actions.pauseSubscriptionAction).toHaveBeenCalledWith({
        email: "a@b.co",
        subscriptionId: "s1",
        startsOn: "2026-11-10",
        endsOn: "2026-11-20",
        reason: "away",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Paused until 2026-11-20");
  });

  it("closes after a pause without calling it unavailable", async () => {
    holdDialogsWhileClosing();
    form();
    setEnd("2026-11-20");
    const dialog = await openDialog("Pause");
    expect(dialog).toHaveTextContent(
      "Your reason is saved with this action in the activity log.",
    );
    await userEvent.type(within(dialog).getByLabelText("Reason"), "away");
    await press(dialog, "Pause");
    await waitFor(() => expect(dialog).toHaveAttribute("data-state", "closed"));

    expect(
      screen.queryByText("This action is no longer available."),
    ).not.toBeInTheDocument();
    await press(dialog, "Pause");
    expect(actions.pauseSubscriptionAction).toHaveBeenCalledTimes(1);

    finishClosing();
    await waitFor(() =>
      expect(screen.getByLabelText("Back on")).toHaveValue(""),
    );
    expect(screen.getByRole("button", { name: "Pause" })).toBeDisabled();
  });

  it("shows the server's refusal and keeps the dates", async () => {
    actions.pauseSubscriptionAction.mockResolvedValue({
      success: false,
      error: "That overlaps another pause.",
    });
    form();
    setEnd("2026-11-20");
    const dialog = await openDialog("Pause");
    await userEvent.type(within(dialog).getByLabelText("Reason"), "away");
    await press(dialog, "Pause");
    expect(
      await within(dialog).findByText("That overlaps another pause."),
    ).toBeInTheDocument();
    await press(dialog, "Cancel");
    expect(screen.getByLabelText("Back on")).toHaveValue("2026-11-20");
  });
});

describe("ChangePlanForm", () => {
  const options = [
    {
      slug: "qkit",
      label: "Pro",
      hint: "Upgrades now.",
      kind: "upgrade" as const,
    },
    {
      slug: "loopkit",
      label: "LoopKit",
      hint: "Takes effect at renewal.",
      kind: "downgrade" as const,
    },
  ];

  it("keeps the button busy until the plan change settles", async () => {
    let finish: (v: unknown) => void = () => {};
    actions.changePlanAction.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(
      <ChangePlanForm email="a@b.co" subscriptionId="s1" options={options} />,
    );
    await press(await openDialog("Change plan"), "Change plan");
    const busy = await screen.findByRole("button", { name: "Saving…" });
    expect(busy).toBeDisabled();
    finish({ success: false, error: "no" });
    expect(
      await screen.findByRole("button", { name: "Change plan" }),
    ).toBeEnabled();
  });

  it("shows the hint for the chosen plan and announces what to collect", async () => {
    actions.changePlanAction.mockResolvedValue({
      success: true,
      kind: "upgrade",
      owedCents: 250,
      effectiveOn: "2026-11-10T00:00:00Z",
    });
    render(
      <ChangePlanForm email="a@b.co" subscriptionId="s1" options={options} />,
    );
    expect(screen.getByText("Upgrades now.")).toBeInTheDocument();
    const dialog = await openDialog("Change plan");
    expect(dialog).toHaveTextContent("Change a@b.co to Pro?");
    expect(dialog).toHaveTextContent("Upgrades now.");
    expect(actions.changePlanAction).not.toHaveBeenCalled();
    await press(dialog, "Change plan");
    await waitFor(() =>
      expect(actions.changePlanAction).toHaveBeenCalledWith({
        email: "a@b.co",
        subscriptionId: "s1",
        planSlug: "qkit",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Now on Pro. Collect S$2.50 by PayNow.",
    );
  });

  it("keeps the confirmed plan on screen when the offer changes under it", async () => {
    holdDialogsWhileClosing();
    let finish: (v: unknown) => void = () => {};
    actions.changePlanAction.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const form = (offered: typeof options) => (
      <ChangePlanForm email="a@b.co" subscriptionId="s1" options={offered} />
    );
    const { rerender } = render(form(options));
    const dialog = await openDialog("Change plan");
    await press(dialog, "Change plan");
    // The page refreshes with the new plan no longer on offer.
    rerender(form([options[1]]));
    finish({
      success: true,
      kind: "upgrade",
      owedCents: 250,
      effectiveOn: "2026-11-10T00:00:00Z",
    });
    await waitFor(() => expect(dialog).toHaveAttribute("data-state", "closed"));

    expect(
      screen.queryByText("This action is no longer available."),
    ).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent("Change a@b.co to Pro?");
    expect(dialog).toHaveTextContent("Upgrades now.");

    finishClosing();
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Change plan" })).toBeEnabled();
    expect(screen.getByText("Takes effect at renewal.")).toBeInTheDocument();
  });

  it("releases the held plan when the request itself fails", async () => {
    actions.changePlanAction.mockRejectedValue(new Error("offline"));
    const form = (offered: typeof options) => (
      <ChangePlanForm email="a@b.co" subscriptionId="s1" options={offered} />
    );
    const { rerender } = render(form(options));
    const dialog = await openDialog("Change plan");
    await press(dialog, "Change plan");
    await waitFor(() => expect(dialog).toHaveTextContent("offline"));
    rerender(form([options[1]]));
    expect(dialog).toHaveTextContent("Takes effect at renewal.");
  });

  it("announces a scheduled downgrade with its date", async () => {
    actions.changePlanAction.mockResolvedValue({
      success: true,
      kind: "downgrade",
      owedCents: 0,
      effectiveOn: "2026-12-01T00:00:00Z",
    });
    render(
      <ChangePlanForm
        email="a@b.co"
        subscriptionId="s1"
        options={[options[1]]}
      />,
    );
    await press(await openDialog("Change plan"), "Change plan");
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringMatching(/^Changes to LoopKit on /),
      ),
    );
  });

  it("shows the error when the change is refused and renders nothing without options", async () => {
    actions.changePlanAction.mockResolvedValue({
      success: false,
      error: "nope",
    });
    const { unmount } = render(
      <ChangePlanForm email="a@b.co" subscriptionId="s1" options={options} />,
    );
    const dialog = await openDialog("Change plan");
    await press(dialog, "Change plan");
    expect(await within(dialog).findByText("nope")).toBeInTheDocument();
    unmount();
    const { container } = render(
      <ChangePlanForm email="a@b.co" subscriptionId="s1" options={[]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("confirm buttons", () => {
  it("ends a pause after confirming", async () => {
    render(<EndPauseButton email="a@b.co" pauseId="p1" />);
    await userEvent.click(screen.getByRole("button", { name: "End pause" }));
    const confirm = await screen.findAllByRole("button", {
      name: "End pause",
    });
    await userEvent.click(confirm[confirm.length - 1]);
    await waitFor(() =>
      expect(actions.endPauseAction).toHaveBeenCalledWith({
        email: "a@b.co",
        pauseId: "p1",
      }),
    );
  });

  it("drops a scheduled change after confirming", async () => {
    render(<ClearScheduledButton email="a@b.co" subscriptionId="s1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "Keep current plan" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Drop change" }),
    );
    await waitFor(() =>
      expect(actions.clearScheduledPlanAction).toHaveBeenCalledWith({
        email: "a@b.co",
        subscriptionId: "s1",
      }),
    );
  });
});
