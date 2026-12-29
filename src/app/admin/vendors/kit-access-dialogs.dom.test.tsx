// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";

const actions = vi.hoisted(() => ({
  grantKitAction: vi.fn(),
  revokeKitAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("./actions", () => actions);

import { GrantForm } from "./grant-form";
import { RevokeButton } from "./revoke-button";

const tap = (user: ReturnType<typeof userEvent.setup>, target: Element) =>
  user.pointer({ keys: "[TouchA]", target });
const sent = (mock: typeof actions.grantKitAction) =>
  Object.fromEntries(mock.mock.calls[0][0] as FormData);

beforeEach(() => {
  vi.clearAllMocks();
  actions.grantKitAction.mockResolvedValue({ success: true });
  actions.revokeKitAction.mockResolvedValue({ success: true });
});

describe("GrantForm", () => {
  const form = (defaultEmail?: string) =>
    render(
      <GrantForm
        products={[{ slug: "qkit", name: "QKit" }]}
        defaultEmail={defaultEmail}
      />,
    );
  const trigger = () => screen.getByRole("button", { name: "Grant access" });

  it("cannot be opened without an email address", () => {
    form();
    expect(trigger()).toBeDisabled();
  });

  it("names the kit and vendor, and opening or cancelling writes nothing", async () => {
    const user = userEvent.setup();
    form("v@b.sg");

    await tap(user, trigger());
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Grant QKit access to v@b.sg?");
    expect(actions.grantKitAction).not.toHaveBeenCalled();
    await tap(user, within(dialog).getByRole("button", { name: "Cancel" }));

    expect(actions.grantKitAction).not.toHaveBeenCalled();
    expect(trigger().className).toContain("min-h-11");
  });

  it("grants on confirm by touch and empties the field", async () => {
    const user = userEvent.setup();
    form();
    await user.type(screen.getByLabelText("Vendor email"), "v@b.sg");

    await tap(user, trigger());
    await tap(
      user,
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Grant access",
      }),
    );

    await waitFor(() =>
      expect(screen.getByLabelText("Vendor email")).toHaveValue(""),
    );
    expect(sent(actions.grantKitAction)).toEqual({
      email: "v@b.sg",
      slug: "qkit",
    });
    expect(toast.success).toHaveBeenCalledWith("Granted qkit to v@b.sg");
  });

  it("toasts a refusal and keeps the email", async () => {
    actions.grantKitAction.mockResolvedValue({ success: false, error: "no" });
    const user = userEvent.setup();
    form("v@b.sg");

    await user.click(trigger());
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Grant access",
      }),
    );

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("no"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("no");
    expect(screen.getByDisplayValue("v@b.sg")).toBeInTheDocument();
  });
});

describe("RevokeButton", () => {
  const trigger = () => screen.getByRole("button", { name: "Revoke qkit" });

  it("names the kit and vendor, and opening or cancelling writes nothing", async () => {
    const user = userEvent.setup();
    render(<RevokeButton email="v@b.sg" slug="qkit" />);

    await tap(user, trigger());
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Revoke qkit from v@b.sg?");
    await tap(user, within(dialog).getByRole("button", { name: "Cancel" }));

    expect(actions.revokeKitAction).not.toHaveBeenCalled();
    expect(trigger().className).toContain("min-h-11");
  });

  it("states what goes and what stays", async () => {
    render(<RevokeButton email="v@b.sg" slug="qkit" />);

    await userEvent.click(trigger());
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "Deletes this email's qkit entry in Merqo (access, waitlist or setup). Subscriptions, passes, trials and qkit data stay. If qkit is live and still reports them active, the entry returns when their dashboard next checks the kits. Your reason is saved in the activity log.",
    );
    expect(dialog).toHaveTextContent(
      "While it is gone, they cannot ask Merqo to upgrade or cancel from their qkit card.",
    );
  });

  it("needs a reason, then revokes by touch", async () => {
    const user = userEvent.setup();
    render(<RevokeButton email="v@b.sg" slug="qkit" />);

    await tap(user, trigger());
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "Revoke" });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Reason"), "left");
    await tap(user, confirm);

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(sent(actions.revokeKitAction)).toEqual({
      email: "v@b.sg",
      slug: "qkit",
      reason: "left",
    });
  });

  it("toasts a refusal", async () => {
    actions.revokeKitAction.mockResolvedValue({ success: false, error: "no" });
    const user = userEvent.setup();
    render(<RevokeButton email="v@b.sg" slug="qkit" />);

    await user.click(trigger());
    const dialog = screen.getByRole("alertdialog");
    await user.type(within(dialog).getByLabelText("Reason"), "left");
    await user.click(within(dialog).getByRole("button", { name: "Revoke" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("no"));
  });
});
