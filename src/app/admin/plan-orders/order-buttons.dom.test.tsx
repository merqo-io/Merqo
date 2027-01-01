// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const m = vi.hoisted(() => ({
  check: vi.fn(),
  confirm: vi.fn(),
  retry: vi.fn(),
  cancel: vi.fn(),
  reject: vi.fn(),
  close: vi.fn(),
}));
vi.mock("./actions", () => ({
  checkPlanOrderAction: m.check,
  confirmPlanOrderAction: m.confirm,
  retryPlanOrderGrantAction: m.retry,
  cancelPlanOrderAction: m.cancel,
  rejectPlanOrderAction: m.reject,
  closeRefundedPlanOrderAction: m.close,
}));

import { OrderButtons } from "./order-buttons";

const ORDER = "Pro (monthly) for vendor@example.com, S$12.00";
const WHY = "Vendor asked for it";

beforeEach(() => {
  vi.clearAllMocks();
  m.check.mockResolvedValue({ success: true });
  m.confirm.mockResolvedValue({ success: true });
  m.retry.mockResolvedValue({ success: true });
  m.cancel.mockResolvedValue({ success: true });
  m.reject.mockResolvedValue({ success: true });
  m.close.mockResolvedValue({ success: true });
});

type Props = Partial<ComponentProps<typeof OrderButtons>>;

function setup(props: Props = {}) {
  const user = userEvent.setup();
  const view = render(
    <OrderButtons
      id="o1"
      order={ORDER}
      open
      cancellable={false}
      stuck={false}
      {...props}
    />,
  );
  const button = (name: string) => screen.getByRole("button", { name });
  // A tap with no hover first, as on a phone or tablet.
  const tap = (name: string) =>
    user.pointer({ keys: "[TouchA]", target: button(name) });
  return { ...view, user, button, tap };
}

it("renders nothing for a closed order", () => {
  const { container } = setup({ open: false });
  expect(container).toBeEmptyDOMElement();
});

it("offers only the check button for a plain open order", () => {
  setup();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Check payment" })).toBeTruthy();
});

it("checks at once, with no dialog", async () => {
  const { tap } = setup();
  await tap("Check payment");
  await waitFor(() => expect(m.check).toHaveBeenCalledWith({ id: "o1" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("shows the error a check returns", async () => {
  m.check.mockResolvedValue({ success: false, error: "Could not check." });
  const { tap } = setup();
  await tap("Check payment");
  expect(await screen.findByText("Could not check.")).toBeTruthy();
});

const DIALOGS = [
  {
    trigger: "Confirm payment",
    props: { confirmable: true },
    says: /money is in your bank app.*if the checks pass, PayKit marks the payment confirmed and the plan is granted.*check the order card/i,
    accept: "Yes, I received it",
    back: "Not yet",
    action: m.confirm,
    reason: false,
  },
  {
    trigger: "Retry grant",
    props: { stuck: true },
    says: /plan is granted if the checks pass, and no money moves.*check the order card/i,
    accept: "Retry grant now",
    back: "Not yet",
    action: m.retry,
    reason: false,
  },
  {
    trigger: "Cancel",
    props: { cancellable: true },
    says: /will not be granted.*can still take money.*flagged for a refund/i,
    accept: "Cancel order",
    back: "Keep order",
    action: m.cancel,
    reason: true,
  },
  {
    trigger: "Reject",
    props: { rejectable: true },
    says: /claim is withdrawn in PayKit.*order is cancelled.*not sent to the vendor/i,
    accept: "Reject payment",
    back: "Keep order",
    action: m.reject,
    reason: true,
  },
  {
    trigger: "Close as refunded",
    props: { closable: true },
    says: /Refund the vendor first\. This does not move money/,
    accept: "Yes, I refunded it",
    back: "Keep order",
    action: m.close,
    reason: true,
  },
];

describe.each(DIALOGS)("$trigger", (dialog) => {
  it("is absent unless the order allows it", () => {
    setup();
    expect(screen.queryByRole("button", { name: dialog.trigger })).toBeNull();
  });

  it("opens by touch, names the order and does nothing yet", async () => {
    const { tap } = setup(dialog.props);
    await tap(dialog.trigger);
    const box = screen.getByRole("alertdialog");
    expect(box).toHaveTextContent(ORDER);
    expect(box).toHaveTextContent(dialog.says);
    expect(dialog.action).not.toHaveBeenCalled();
  });

  it("does nothing when backed out of", async () => {
    const { tap } = setup(dialog.props);
    await tap(dialog.trigger);
    await tap(dialog.back);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(dialog.action).not.toHaveBeenCalled();
  });

  it("runs once accepted, by touch", async () => {
    const { user, tap, button } = setup(dialog.props);
    await tap(dialog.trigger);
    if (dialog.reason) {
      expect(button(dialog.accept)).toBeDisabled();
      await user.type(screen.getByRole("textbox"), WHY);
    } else {
      expect(screen.queryByRole("textbox")).toBeNull();
    }
    await tap(dialog.accept);
    await waitFor(() =>
      expect(dialog.action).toHaveBeenCalledWith(
        dialog.reason ? { id: "o1", reason: WHY } : { id: "o1" },
      ),
    );
  });

  it("keeps the trigger large enough to tap", () => {
    const { button } = setup(dialog.props);
    expect(button(dialog.trigger)).toHaveClass("min-h-11");
  });
});

it("keeps a refusal on the card after the button goes away", async () => {
  m.close.mockResolvedValue({ success: false, error: "Already delivered." });
  const { user, tap, rerender } = setup({ closable: true });
  await tap("Close as refunded");
  await user.type(screen.getByRole("textbox"), WHY);
  await tap("Yes, I refunded it");
  await waitFor(() => expect(m.close).toHaveBeenCalled());
  rerender(
    <OrderButtons
      id="o1"
      order={ORDER}
      open
      cancellable={false}
      stuck={false}
    />,
  );
  expect(await screen.findByText("Already delivered.")).toBeTruthy();
});

it("keeps a refusal on the card after the order closes", async () => {
  m.close.mockResolvedValue({ success: false, error: "Already delivered." });
  const { user, tap, rerender } = setup({ closable: true });
  await tap("Close as refunded");
  await user.type(screen.getByRole("textbox"), WHY);
  await tap("Yes, I refunded it");
  await waitFor(() => expect(m.close).toHaveBeenCalled());
  rerender(
    <OrderButtons
      id="o1"
      order={ORDER}
      open={false}
      cancellable={false}
      stuck={false}
    />,
  );
  expect(await screen.findByText("Already delivered.")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("offers only closing for an order part way through a close", () => {
  setup({ closeOnly: true, closable: true });
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(
    screen.getByRole("button", { name: "Close as refunded" }),
  ).toBeInTheDocument();
});
