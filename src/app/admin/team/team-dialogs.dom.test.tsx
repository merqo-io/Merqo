// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";

const actions = vi.hoisted(() => ({
  addTeamMemberAction: vi.fn(),
  removeTeamMemberAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("./actions", () => actions);

import { AddTeamForm } from "./add-team-form";
import { RemoveMember } from "./remove-member";

type User = ReturnType<typeof userEvent.setup>;
const tap = (user: User, target: Element) =>
  user.pointer({ keys: "[TouchA]", target });
const button = (name: string) => screen.getByRole("button", { name });
const dialog = () => screen.getByRole("alertdialog");
const inDialog = (name: string) =>
  within(dialog()).getByRole("button", { name });
const field = () => screen.getByLabelText("Team member email");
const giveReason = (user: User) =>
  user.type(within(dialog()).getByLabelText("Reason"), "Joined");

beforeEach(() => {
  vi.clearAllMocks();
  actions.addTeamMemberAction.mockResolvedValue({ success: true });
  actions.removeTeamMemberAction.mockResolvedValue({ success: true });
});

describe("AddTeamForm", () => {
  it("cannot be opened with a blank or bad email", async () => {
    render(<AddTeamForm />);
    expect(button("Add member")).toBeDisabled();

    await userEvent.type(field(), "person@");

    expect(button("Add member")).toBeDisabled();
    expect(field()).toHaveAccessibleDescription(
      "Enter a valid email address to add a member.",
    );
  });

  it("says what the member can do, needs a reason, and cancels cleanly", async () => {
    const user = userEvent.setup();
    render(<AddTeamForm />);
    await user.type(field(), "New@Merqo.io");

    await tap(user, button("Add member"));
    expect(dialog()).toHaveTextContent("Add new@merqo.io to the team?");
    expect(dialog()).toHaveTextContent(
      "They can see and change the whole admin, including billing and this team list. Opening it needs two-step sign-in, which they set up then if they have none. Your reason is saved with this action in the activity log.",
    );
    expect(inDialog("Add member")).toBeDisabled();
    await tap(user, inDialog("Cancel"));

    expect(actions.addTeamMemberAction).not.toHaveBeenCalled();
    expect(button("Add member").className).toContain("min-h-11");
  });

  it("adds on confirm by touch and empties the field", async () => {
    const user = userEvent.setup();
    render(<AddTeamForm />);
    await user.type(field(), "New@Merqo.io");

    await tap(user, button("Add member"));
    await giveReason(user);
    await tap(user, inDialog("Add member"));

    await waitFor(() => expect(field()).toHaveValue(""));
    expect(actions.addTeamMemberAction).toHaveBeenCalledExactlyOnceWith({
      email: "new@merqo.io",
      reason: "Joined",
    });
    expect(toast.success).toHaveBeenCalledWith(
      "Added new@merqo.io to the team.",
    );
  });

  it("toasts a refusal and keeps the email", async () => {
    actions.addTeamMemberAction.mockResolvedValue({
      success: false,
      error: "nope",
    });
    const user = userEvent.setup();
    render(<AddTeamForm />);
    await user.type(field(), "new@merqo.io");

    await tap(user, button("Add member"));
    await giveReason(user);
    await tap(user, inDialog("Add member"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("nope"));
    expect(field()).toHaveValue("new@merqo.io");
  });
});

describe("RemoveMember", () => {
  const mount = () =>
    render(<RemoveMember userId="member-1" label="a@merqo.io" />);
  const trigger = () => button("Remove a@merqo.io from the team");

  it("names the button itself and shows only Remove", () => {
    mount();

    expect(trigger()).toHaveTextContent(/^Remove$/);
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });

  it("is big enough to touch and says what is lost", async () => {
    const user = userEvent.setup();
    mount();
    expect(trigger().className).toContain("min-h-11");
    expect(trigger().className).toContain("min-w-11");

    await tap(user, trigger());
    expect(dialog()).toHaveTextContent("Remove a@merqo.io from the team?");
    expect(dialog()).toHaveTextContent(
      "They lose access to the whole admin, including vendors, billing and this team list. Their merqo account stays, and you can add them again. Your reason is saved with this action in the activity log.",
    );
    expect(inDialog("Remove")).toBeDisabled();
    await tap(user, inDialog("Cancel"));

    expect(actions.removeTeamMemberAction).not.toHaveBeenCalled();
  });

  it("removes on confirm by touch", async () => {
    const user = userEvent.setup();
    mount();

    await tap(user, trigger());
    await giveReason(user);
    await tap(user, inDialog("Remove"));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Removed a@merqo.io from the team",
      ),
    );
    expect(actions.removeTeamMemberAction).toHaveBeenCalledExactlyOnceWith({
      userId: "member-1",
      reason: "Joined",
    });
  });

  it("toasts a refusal", async () => {
    actions.removeTeamMemberAction.mockResolvedValue({
      success: false,
      error: "nope",
    });
    const user = userEvent.setup();
    mount();

    await tap(user, trigger());
    await giveReason(user);
    await tap(user, inDialog("Remove"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("nope"));
  });
});
