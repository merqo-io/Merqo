// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";

const actions = vi.hoisted(() => ({
  grantSubscriptionAction: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
  refundEndSubscriptionAction: vi.fn(),
  mintEventPassAction: vi.fn(),
  cancelEventPassAction: vi.fn(),
  repushEntitlementsAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("./subscription-actions", () => actions);

import {
  CancelEventPassButton,
  CancelSubscriptionButton,
  GrantSubscriptionForm,
  MintEventPassForm,
  RefundEndSubscriptionButton,
  RepushButton,
  SettleEventPassButton,
} from "./subscription-controls";

const plans = [
  { slug: "qkit", monthlyCents: 1600 },
  { slug: "all_access", monthlyCents: 3600 },
];

beforeEach(() => {
  vi.clearAllMocks();
  actions.grantSubscriptionAction.mockResolvedValue({ success: true });
  actions.cancelSubscriptionAction.mockResolvedValue({ success: true });
  actions.refundEndSubscriptionAction.mockResolvedValue({ success: true });
  actions.mintEventPassAction.mockResolvedValue({ success: true });
  actions.cancelEventPassAction.mockResolvedValue({ success: true });
});

function grantForm(
  overrides: Partial<Parameters<typeof GrantSubscriptionForm>[0]> = {},
) {
  return (
    <GrantSubscriptionForm
      email="v@x.com"
      plans={plans}
      today="2026-11-02"
      founderSlotsLeft={5}
      founderPlans={[]}
      current={[]}
      request={null}
      {...overrides}
    />
  );
}

it("submits today's dates and the first plan by default, with no price and founder off", async () => {
  const user = userEvent.setup();
  render(grantForm());
  expect(screen.queryByLabelText("Price charged (S$)")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Save subscription" }));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  expect(actions.grantSubscriptionAction).toHaveBeenCalledWith({
    email: "v@x.com",
    planSlug: "qkit",
    interval: "month",
    periodStart: "2026-11-02",
    renewalAnchor: "2026-11-02",
    founder: false,
    replaceCurrent: true,
    requestId: undefined,
  });
});

it("offers to replace the current plan and sends the choice", async () => {
  const user = userEvent.setup();
  render(grantForm({ current: ["Pro"] }));
  const toggle = screen.getByRole("switch", {
    name: "Replace current plan (Pro)",
  });
  expect(toggle).toBeChecked();
  await user.click(toggle);
  await user.click(screen.getByRole("button", { name: "Save subscription" }));
  await waitFor(() =>
    expect(actions.grantSubscriptionAction).toHaveBeenCalledWith(
      expect.objectContaining({ replaceCurrent: false }),
    ),
  );
});

it("hides the replace switch when the vendor has no active plan", () => {
  render(grantForm());
  expect(screen.queryByRole("switch", { name: /Replace current/ })).toBeNull();
});

it("prefills the plan from a request and sends its id", async () => {
  const user = userEvent.setup();
  render(grantForm({ request: { id: "req-1", planSlug: "all_access" } }));
  await user.click(screen.getByRole("button", { name: "Save subscription" }));
  await waitFor(() =>
    expect(actions.grantSubscriptionAction).toHaveBeenCalled(),
  );
  expect(actions.grantSubscriptionAction).toHaveBeenCalledWith(
    expect.objectContaining({ planSlug: "all_access", requestId: "req-1" }),
  );
});

it("defaults the founder switch on when it applies and sends the choice", async () => {
  const user = userEvent.setup();
  render(grantForm({ founderPlans: ["qkit"] }));
  const toggle = screen.getByRole("switch", { name: "Grant as founder" });
  expect(toggle).toBeChecked();
  await user.click(screen.getByRole("button", { name: "Save subscription" }));
  await waitFor(() =>
    expect(actions.grantSubscriptionAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ founder: true }),
    ),
  );
  await user.click(toggle);
  await user.click(screen.getByRole("button", { name: "Save subscription" }));
  await waitFor(() =>
    expect(actions.grantSubscriptionAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ founder: false }),
    ),
  );
});

it("keeps the founder switch off and locked when it does not apply", () => {
  render(grantForm());
  const toggle = screen.getByRole("switch", { name: "Grant as founder" });
  expect(toggle).not.toBeChecked();
  expect(toggle).toBeDisabled();
});

it("keeps a hand-edited renewal anchor and states that the price comes from the founder pricing note", async () => {
  const user = userEvent.setup();
  render(grantForm());
  expect(
    screen.getByText(/Founder pricing applies only when this is on/),
  ).toHaveTextContent("5 spots left");
  const anchor = screen.getByLabelText("Billing anchor date");
  await user.clear(anchor);
  await user.type(anchor, "2027-01-15");
  await user.click(screen.getByRole("button", { name: "Save subscription" }));
  await waitFor(() =>
    expect(actions.grantSubscriptionAction).toHaveBeenCalledWith(
      expect.objectContaining({ renewalAnchor: "2027-01-15" }),
    ),
  );
});

it("shows the error when granting fails", async () => {
  actions.grantSubscriptionAction.mockResolvedValue({
    success: false,
    error: "All 20 founder slots are taken.",
  });
  const user = userEvent.setup();
  render(grantForm());
  await user.click(screen.getByRole("button", { name: "Save subscription" }));
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith("All 20 founder slots are taken."),
  );
});

it("mints a pass from the chosen start date", async () => {
  const user = userEvent.setup();
  render(
    <MintEventPassForm
      email="v@x.com"
      today="2026-11-02"
      priceCents={1400}
      durationDays={3}
    />,
  );
  expect(screen.getByText(/Runs 3 days/)).toHaveTextContent("S$14.00");
  await user.click(screen.getByRole("button", { name: "Mint event pass" }));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  expect(actions.mintEventPassAction).toHaveBeenCalledWith({
    email: "v@x.com",
    startsAt: "2026-11-02",
  });
});

it("shows the error when minting fails", async () => {
  actions.mintEventPassAction.mockResolvedValue({
    success: false,
    error: "No.",
  });
  const user = userEvent.setup();
  render(
    <MintEventPassForm
      email="v@x.com"
      today="2026-11-02"
      priceCents={1400}
      durationDays={3}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Mint event pass" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No."));
});

it("confirms before cancelling a subscription and passes the request id", async () => {
  const user = userEvent.setup();
  render(
    <CancelSubscriptionButton
      email="v@x.com"
      subscriptionId="sub-1"
      label="Pro"
      requestId="req-1"
    />,
  );
  await user.click(
    screen.getByRole("button", {
      name: "Cancel Pro for v@x.com at period end",
    }),
  );
  expect(actions.cancelSubscriptionAction).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole("button", { name: "Cancel at period end" }),
  );
  await waitFor(() =>
    expect(actions.cancelSubscriptionAction).toHaveBeenCalledWith({
      email: "v@x.com",
      subscriptionId: "sub-1",
      requestId: "req-1",
    }),
  );
});

it("confirms before refunding and ending a subscription now", async () => {
  const user = userEvent.setup();
  render(
    <RefundEndSubscriptionButton
      email="v@x.com"
      subscriptionId="sub-1"
      label="Pro"
    />,
  );
  await user.click(
    screen.getByRole("button", { name: "Refund and end Pro now for v@x.com" }),
  );
  expect(actions.refundEndSubscriptionAction).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("Reason (optional)"), "double charge");
  await user.click(
    screen.getByRole("button", { name: "Refund and end now", hidden: false }),
  );
  await waitFor(() =>
    expect(actions.refundEndSubscriptionAction).toHaveBeenCalledWith({
      email: "v@x.com",
      subscriptionId: "sub-1",
      reason: "double charge",
    }),
  );
});

it("clears the refund reason when the dialog is dismissed", async () => {
  const user = userEvent.setup();
  render(
    <RefundEndSubscriptionButton
      email="v@x.com"
      subscriptionId="sub-1"
      label="Pro"
    />,
  );
  const open = () =>
    user.click(
      screen.getByRole("button", {
        name: "Refund and end Pro now for v@x.com",
      }),
    );
  await open();
  await user.type(screen.getByLabelText("Reason (optional)"), "oops");
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await open();
  expect(screen.getByLabelText("Reason (optional)")).toHaveValue("");
});

it("paints a non-destructive confirm button neutral", async () => {
  const user = userEvent.setup();
  render(
    <>
      <SettleEventPassButton
        email="v@x.com"
        passId="pass-1"
        disabled={false}
        topUpCents={null}
      />
    </>,
  );
  await user.click(
    screen.getByRole("button", {
      name: "Mark the event pass for v@x.com settled",
    }),
  );
  const confirm = screen.getByRole("button", { name: "Mark settled" });
  expect(confirm.className).not.toContain("bg-destructive");
});

it("confirms before cancelling an event pass", async () => {
  const user = userEvent.setup();
  render(<CancelEventPassButton email="v@x.com" passId="pass-1" />);
  await user.click(
    screen.getByRole("button", { name: "Cancel the event pass for v@x.com" }),
  );
  await user.click(screen.getByRole("button", { name: "Cancel pass" }));
  await waitFor(() =>
    expect(actions.cancelEventPassAction).toHaveBeenCalledWith({
      email: "v@x.com",
      passId: "pass-1",
    }),
  );
});

it("reports a clean re-push, a partial one and an error", async () => {
  const user = userEvent.setup();
  render(<RepushButton email="v@x.com" />);
  const button = screen.getByRole("button", { name: "Re-push to kits" });

  actions.repushEntitlementsAction.mockResolvedValueOnce({
    success: true,
    pushed: 3,
    failed: 0,
  });
  await user.click(button);
  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith("Updated 3 kits"),
  );

  actions.repushEntitlementsAction.mockResolvedValueOnce({
    success: true,
    pushed: 1,
    failed: 2,
  });
  await user.click(button);
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      "2 kits could not be updated. Try again.",
    ),
  );

  actions.repushEntitlementsAction.mockResolvedValueOnce({
    success: true,
    pushed: 1,
    failed: 1,
  });
  await user.click(button);
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      "1 kit could not be updated. Try again.",
    ),
  );

  actions.repushEntitlementsAction.mockResolvedValueOnce({
    success: true,
    pushed: 1,
    failed: 0,
  });
  await user.click(button);
  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith("Updated 1 kit"),
  );

  actions.repushEntitlementsAction.mockResolvedValueOnce({
    success: false,
    error: "Nope",
  });
  await user.click(button);
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nope"));
});
