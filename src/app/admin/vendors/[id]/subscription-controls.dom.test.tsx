// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";

const actions = vi.hoisted(() => ({
  grantSubscriptionAction: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
  refundEndSubscriptionAction: vi.fn(),
  mintEventPassAction: vi.fn(),
  cancelEventPassAction: vi.fn(),
  settleEventPassAction: vi.fn(),
  repushEntitlementsAction: vi.fn(),
}));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock("./subscription-actions", () => actions);

import {
  finishClosing,
  holdDialogsWhileClosing,
} from "../../../../../test/closing-dialog";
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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  actions.grantSubscriptionAction.mockResolvedValue({ success: true });
  actions.cancelSubscriptionAction.mockResolvedValue({ success: true });
  actions.refundEndSubscriptionAction.mockResolvedValue({ success: true });
  actions.mintEventPassAction.mockResolvedValue({ success: true });
  actions.cancelEventPassAction.mockResolvedValue({ success: true });
  actions.settleEventPassAction.mockResolvedValue({ success: true });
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

async function saveGrant() {
  await press(await openDialog("Save subscription"), "Grant subscription");
}

const gone = () =>
  waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

const noLongerAvailable = () =>
  screen.queryByText("This action is no longer available.");

it("submits today's dates and the first plan by default, with no price and founder off", async () => {
  render(grantForm());
  expect(screen.queryByLabelText("Price charged (S$)")).toBeNull();
  await saveGrant();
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
  await saveGrant();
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
  render(grantForm({ request: { id: "req-1", planSlug: "all_access" } }));
  await saveGrant();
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
  await saveGrant();
  await waitFor(() =>
    expect(actions.grantSubscriptionAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ founder: true }),
    ),
  );
  await user.click(toggle);
  await saveGrant();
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
  await saveGrant();
  await waitFor(() =>
    expect(actions.grantSubscriptionAction).toHaveBeenCalledWith(
      expect.objectContaining({ renewalAnchor: "2027-01-15" }),
    ),
  );
});

it("shows the server's refusal in the dialog", async () => {
  actions.grantSubscriptionAction.mockResolvedValue({
    success: false,
    error: "All 20 founder slots are taken.",
  });
  render(grantForm());
  await saveGrant();
  expect(
    await screen.findByText("All 20 founder slots are taken."),
  ).toBeInTheDocument();
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  expect(toast.success).not.toHaveBeenCalled();
});

describe("grant confirmation", () => {
  const open = () => openDialog("Save subscription");

  it("says who gets which plan, how, from when and at what price", async () => {
    render(grantForm());
    const dialog = await open();
    expect(dialog).toHaveTextContent("Grant Pro to v@x.com?");
    expect(dialog).toHaveTextContent(
      "v@x.com gets Pro, billed monthly from 2 Nov 2026. Not a founder grant. Price: S$16.00 a month.",
    );
    expect(dialog).not.toHaveTextContent(/replaces|scheduled/);
    expect(within(dialog).queryByLabelText("Reason")).toBeNull();
    expect(actions.grantSubscriptionAction).not.toHaveBeenCalled();
  });

  it("states no figure for a founder or yearly price", async () => {
    const user = userEvent.setup();
    render(grantForm({ founderPlans: ["qkit"] }));
    const founder = await open();
    expect(founder).toHaveTextContent(
      "Granted as a founder, at the founder price worked out when you confirm.",
    );
    expect(founder).not.toHaveTextContent("S$16.00");
    await press(founder, "Cancel");
    await gone();

    await user.click(screen.getByRole("switch", { name: "Grant as founder" }));
    await user.click(
      screen.getByRole("combobox", { name: "Billing interval" }),
    );
    await user.click(screen.getByRole("option", { name: /Yearly/ }));
    expect(await open()).toHaveTextContent(
      "billed yearly from 2 Nov 2026. Not a founder grant. Price: the yearly list price, worked out when you confirm.",
    );
  });

  it("says which plans are replaced or kept", async () => {
    const user = userEvent.setup();
    render(grantForm({ current: ["All Access"] }));
    const replacing = await open();
    expect(replacing).toHaveTextContent("It replaces All Access.");
    await press(replacing, "Cancel");
    await gone();

    await user.click(screen.getByRole("switch", { name: /Replace current/ }));
    expect(await open()).toHaveTextContent(
      "All Access stays active alongside it.",
    );
  });

  it("warns that a scheduled change may be saved instead of a held plan", async () => {
    render(grantForm({ current: ["Pro"] }));
    expect(await open()).toHaveTextContent(
      "The plan they already hold is updated in place. If a plan change is scheduled for it, the scheduled plan and its price are saved instead",
    );
  });

  it("cannot be opened without a start date", async () => {
    render(grantForm());
    await userEvent.clear(screen.getByLabelText("Period start"));
    expect(
      screen.getByRole("button", { name: "Save subscription" }),
    ).toBeDisabled();
  });

  it("closes cleanly, keeps its wording and cannot grant twice", async () => {
    holdDialogsWhileClosing();
    const { rerender } = render(grantForm());
    const dialog = await open();
    await press(dialog, "Grant subscription");
    await waitFor(() => expect(dialog).toHaveAttribute("data-state", "closed"));

    rerender(grantForm({ current: ["Pro"] }));
    expect(dialog).not.toHaveTextContent("updated in place");
    expect(noLongerAvailable()).not.toBeInTheDocument();
    await press(dialog, "Grant subscription");
    expect(actions.grantSubscriptionAction).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith("Saved Pro for v@x.com");

    finishClosing();
    await gone();
    await press(await open(), "Grant subscription");
    await waitFor(() =>
      expect(actions.grantSubscriptionAction).toHaveBeenCalledTimes(2),
    );
  });

  it("closes with a warning when the old plan stayed open", async () => {
    actions.grantSubscriptionAction.mockResolvedValue({
      success: true,
      warning: "Plan saved, but the old plan was not cancelled.",
    });
    render(grantForm());
    await saveGrant();
    await gone();
    expect(toast.warning).toHaveBeenCalledWith(
      "Plan saved, but the old plan was not cancelled.",
    );
    expect(toast.success).not.toHaveBeenCalled();
  });
});

const mintForm = (
  <MintEventPassForm
    email="v@x.com"
    today="2026-12-01"
    priceCents={1400}
    durationDays={3}
  />
);

describe("mint an event pass", () => {
  it("names the vendor, dates and prepaid amount before anything runs", async () => {
    render(mintForm);
    const trigger = screen.getByRole("button", { name: "Mint event pass" });
    expect(trigger).toHaveClass("min-h-11");
    const dialog = await openDialog("Mint event pass");
    for (const line of [
      "Mint an event pass for v@x.com?",
      "The pass starts on 1 Dec 2026 and runs 3 days",
      "S$14.00 is recorded as prepaid",
      "Minting collects no money, so mint only once the vendor has paid.",
    ]) {
      expect(dialog).toHaveTextContent(line);
    }
    // The end is exclusive, so naming it would name a day not covered.
    expect(dialog).not.toHaveTextContent("4 Dec 2026");
    expect(actions.mintEventPassAction).not.toHaveBeenCalled();
    await press(dialog, "Cancel");
    await gone();
    expect(actions.mintEventPassAction).not.toHaveBeenCalled();
  });

  it("cannot mint twice while the dialog closes, then can mint again", async () => {
    holdDialogsWhileClosing();
    render(mintForm);
    const dialog = await openDialog("Mint event pass");
    await press(dialog, "Mint pass");
    await waitFor(() => expect(dialog).toHaveAttribute("data-state", "closed"));
    expect(actions.mintEventPassAction).toHaveBeenCalledWith({
      email: "v@x.com",
      startsAt: "2026-12-01",
    });
    expect(toast.success).toHaveBeenCalledWith(
      "Minted an event pass for v@x.com",
    );
    await press(dialog, "Mint pass");
    expect(actions.mintEventPassAction).toHaveBeenCalledTimes(1);
    finishClosing();
    await gone();
    await press(await openDialog("Mint event pass"), "Mint pass");
    await waitFor(() =>
      expect(actions.mintEventPassAction).toHaveBeenCalledTimes(2),
    );
  });

  it("shows a refusal in the dialog", async () => {
    actions.mintEventPassAction.mockResolvedValue({
      success: false,
      error: "No.",
    });
    render(mintForm);
    await press(await openDialog("Mint event pass"), "Mint pass");
    expect(await screen.findByText("No.")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("cannot be opened without a start date", async () => {
    render(mintForm);
    await userEvent.clear(screen.getByLabelText("Pass starts"));
    expect(
      screen.getByRole("button", { name: "Mint event pass" }),
    ).toBeDisabled();
  });
});

const passProps = {
  email: "v@x.com",
  passId: "pass-1",
  startsAt: "2026-11-30T16:00:00.000Z",
  endsAt: "2026-12-03T16:00:00.000Z",
};
const DATES = "1 Dec 2026 to 4 Dec 2026";

describe.each([
  {
    name: "cancel at period end",
    dismiss: "Cancel",
    action: actions.cancelSubscriptionAction,
    button: (
      <CancelSubscriptionButton
        email="v@x.com"
        subscriptionId="sub-1"
        label="Pro"
        requestId="req-1"
      />
    ),
    trigger: "Cancel Pro at period end",
    confirm: "Cancel at period end",
    text: [
      "Cancel Pro for v@x.com?",
      "To end it now after a refund, use Refund and end Pro now.",
      "They keep the plan until the end of the period they paid for",
      "Your reason is saved with this action in the activity log.",
    ],
    sent: {
      email: "v@x.com",
      subscriptionId: "sub-1",
      requestId: "req-1",
    },
    success: "Pro for v@x.com ends at the end of the period",
  },
  {
    name: "refund and end now",
    dismiss: "Cancel",
    action: actions.refundEndSubscriptionAction,
    button: (
      <RefundEndSubscriptionButton
        email="v@x.com"
        subscriptionId="sub-1"
        label="Pro"
      />
    ),
    trigger: "Refund and end Pro now",
    confirm: "Refund and end now",
    text: [
      "Refund and end Pro for v@x.com now?",
      "Merqo does not move money: send the refund yourself, this only records it.",
      "Their kits drop to Free right away unless another plan or pass covers them.",
      "Your reason is saved with this action in the activity log.",
    ],
    sent: { email: "v@x.com", subscriptionId: "sub-1" },
    success: "Ended Pro for v@x.com and recorded the refund",
  },
  {
    name: "cancel event pass",
    dismiss: "Keep pass",
    action: actions.cancelEventPassAction,
    button: <CancelEventPassButton {...passProps} prepaidCents={1400} />,
    trigger: "Cancel pass",
    confirm: "Cancel this pass",
    text: [
      `Cancel the ${DATES} event pass for v@x.com?`,
      "can no longer be settled",
      "Their plan is not changed.",
      "the S$14.00 prepaid is not refunded",
      "Your reason is saved with this action in the activity log.",
    ],
    sent: { email: "v@x.com", passId: "pass-1" },
    success: "Cancelled the event pass for v@x.com",
  },
  {
    name: "settle event pass",
    dismiss: "Cancel",
    action: actions.settleEventPassAction,
    button: (
      <SettleEventPassButton
        {...passProps}
        prepaidCents={1000}
        disabled={false}
        topUpCents={400}
      />
    ),
    trigger: "Mark settled",
    confirm: "Record and close",
    text: [
      `Settle the ${DATES} event pass for v@x.com?`,
      "Records a top-up of S$4.00 as paid offline",
      "Merqo does not move money: collect it yourself first.",
      "Your reason is saved with this action in the activity log.",
    ],
    sent: { email: "v@x.com", passId: "pass-1" },
    success: "Settled the event pass for v@x.com",
  },
])("$name", (row) => {
  const { action, button, trigger, confirm, dismiss, text, sent, success } =
    row;
  async function openWithReason() {
    const dialog = await openDialog(trigger);
    await userEvent.type(within(dialog).getByLabelText("Reason"), "by phone");
    return dialog;
  }

  it("has a touch-sized trigger and explains what happens", async () => {
    render(button);
    expect(screen.getByRole("button", { name: trigger })).toHaveClass(
      "min-h-11",
    );
    const dialog = await openDialog(trigger);
    for (const line of text) expect(dialog).toHaveTextContent(line);
    expect(
      within(dialog).getByRole("button", { name: confirm }),
    ).toBeDisabled();
    expect(action).not.toHaveBeenCalled();
  });

  it("sends the reason, then survives the button leaving the page", async () => {
    holdDialogsWhileClosing();
    const { rerender } = render(button);
    const dialog = await openWithReason();
    await press(dialog, confirm);
    await waitFor(() => expect(dialog).toHaveAttribute("data-state", "closed"));
    expect(action).toHaveBeenCalledWith({ reason: "by phone", ...sent });
    expect(toast.success).toHaveBeenCalledWith(success);
    await press(dialog, confirm);
    expect(action).toHaveBeenCalledTimes(1);

    rerender(<></>);
    expect(noLongerAvailable()).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("keeps the dialog open on a refusal and clears the reason on reopening", async () => {
    action.mockResolvedValueOnce({ success: false, error: "Already closed." });
    render(button);
    const dialog = await openWithReason();
    await press(dialog, confirm);
    expect(await screen.findByText("Already closed.")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    await press(dialog, dismiss);
    await gone();
    expect(action).toHaveBeenCalledTimes(1);
    expect(
      within(await openDialog(trigger)).getByLabelText("Reason"),
    ).toHaveValue("");
  });
});

it.each([
  ["cancel", "Cancel pass", "Cancel this pass", actions.cancelEventPassAction],
  ["settle", "Mark settled", "Record and close", actions.settleEventPassAction],
])(
  "keeps a %s refusal on screen after the row leaves the page",
  async (_name, trigger, confirm, action) => {
    action.mockResolvedValueOnce({ success: false, error: "Already closed." });
    const { rerender } = render(
      trigger === "Cancel pass" ? (
        <CancelEventPassButton {...passProps} prepaidCents={1400} />
      ) : (
        <SettleEventPassButton
          {...passProps}
          prepaidCents={1400}
          disabled={false}
          topUpCents={0}
        />
      ),
    );
    const dialog = await openDialog(trigger);
    await userEvent.type(within(dialog).getByLabelText("Reason"), "by phone");
    await press(dialog, confirm);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Already closed."),
    );
    rerender(<></>);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  },
);

it("explains by touch why settling is paused", async () => {
  render(
    <SettleEventPassButton
      {...passProps}
      prepaidCents={1400}
      disabled
      topUpCents={null}
    />,
  );
  await userEvent.pointer({
    keys: "[TouchA]",
    target: screen.getByRole("button", { name: "Why settle is disabled" }),
  });
  expect(
    await screen.findAllByText(
      "Usage could not be loaded, so settling is paused. Reload the page to try again.",
    ),
  ).not.toHaveLength(0);
});

it("says nothing is due when the prepaid amount covers the pass", async () => {
  render(
    <SettleEventPassButton
      {...passProps}
      prepaidCents={1400}
      disabled={false}
      topUpCents={0}
    />,
  );
  const dialog = await openDialog("Mark settled");
  expect(dialog).toHaveTextContent("No top-up is due");
  expect(dialog).not.toHaveTextContent("as paid offline");
  await press(dialog, "Cancel");
  await gone();
  expect(actions.settleEventPassAction).not.toHaveBeenCalled();
});

describe("re-push", () => {
  const rePush = async () => {
    await press(await openDialog("Re-push to kits"), "Re-push");
    await gone();
  };

  it("confirms first, then reports a clean or partial push", async () => {
    render(<RepushButton email="v@x.com" />);
    expect(screen.getByRole("button", { name: "Re-push to kits" })).toHaveClass(
      "min-h-11",
    );

    for (const [pushed, failed] of [
      [3, 0],
      [1, 0],
      [1, 2],
      [1, 1],
    ]) {
      actions.repushEntitlementsAction.mockResolvedValueOnce({
        success: true,
        pushed,
        failed,
      });
      await rePush();
    }
    expect(vi.mocked(toast.success).mock.calls).toEqual([
      ["Updated 3 kits"],
      ["Updated 1 kit"],
    ]);
    expect(vi.mocked(toast.error).mock.calls).toEqual([
      ["2 kits could not be updated. Try again."],
      ["1 kit could not be updated. Try again."],
    ]);
  });

  it("shows a refusal in the dialog", async () => {
    actions.repushEntitlementsAction.mockResolvedValueOnce({
      success: false,
      error: "Nope",
    });
    render(<RepushButton email="v@x.com" />);
    await press(await openDialog("Re-push to kits"), "Re-push");
    expect(await screen.findByText("Nope")).toBeInTheDocument();
  });

  it("cannot push twice while the dialog closes", async () => {
    holdDialogsWhileClosing();
    actions.repushEntitlementsAction.mockResolvedValue({
      success: true,
      pushed: 1,
      failed: 0,
    });
    render(<RepushButton email="v@x.com" />);
    const dialog = await openDialog("Re-push to kits");
    await press(dialog, "Re-push");
    await waitFor(() => expect(dialog).toHaveAttribute("data-state", "closed"));
    await press(dialog, "Re-push");
    expect(actions.repushEntitlementsAction).toHaveBeenCalledTimes(1);
    expect(noLongerAvailable()).not.toBeInTheDocument();
    finishClosing();
    await gone();
  });
});
