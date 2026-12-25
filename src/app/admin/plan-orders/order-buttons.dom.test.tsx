// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const m = vi.hoisted(() => ({
  check: vi.fn(),
  confirm: vi.fn(),
  retry: vi.fn(),
  cancel: vi.fn(),
  close: vi.fn(),
}));
vi.mock("./actions", () => ({
  checkPlanOrderAction: m.check,
  confirmPlanOrderAction: m.confirm,
  retryPlanOrderGrantAction: m.retry,
  cancelPlanOrderAction: m.cancel,
  closeRefundedPlanOrderAction: m.close,
}));

import { OrderButtons } from "./order-buttons";

beforeEach(() => {
  vi.clearAllMocks();
  m.check.mockResolvedValue({ success: true });
  m.confirm.mockResolvedValue({ success: true });
  m.retry.mockResolvedValue({ success: true });
  m.cancel.mockResolvedValue({ success: true });
  m.close.mockResolvedValue({ success: true });
});

it("renders nothing for a closed order", () => {
  const { container } = render(
    <OrderButtons id="o1" open={false} cancellable={false} stuck={false} />,
  );
  expect(container).toBeEmptyDOMElement();
});

it("offers only the check button for a plain open order", () => {
  render(<OrderButtons id="o1" open cancellable={false} stuck={false} />);
  expect(screen.getByRole("button", { name: "Check payment" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Retry grant" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
});

it("runs each action with the order id", async () => {
  const user = userEvent.setup();
  render(<OrderButtons id="o1" open cancellable stuck />);
  await user.click(screen.getByRole("button", { name: "Check payment" }));
  await waitFor(() => expect(m.check).toHaveBeenCalledWith({ id: "o1" }));
  await user.click(screen.getByRole("button", { name: "Retry grant" }));
  await waitFor(() => expect(m.retry).toHaveBeenCalledWith({ id: "o1" }));
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(m.cancel).toHaveBeenCalledWith({ id: "o1" }));
});

it("shows the error an action returns", async () => {
  m.cancel.mockResolvedValue({ success: false, error: "Too late." });
  const user = userEvent.setup();
  render(<OrderButtons id="o1" open cancellable stuck={false} />);
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(await screen.findByText("Too late.")).toBeTruthy();
});

it("offers confirm only for a paid-claimed order", () => {
  const { rerender } = render(
    <OrderButtons id="o1" open cancellable stuck={false} />,
  );
  expect(screen.queryByRole("button", { name: "Confirm payment" })).toBeNull();
  rerender(<OrderButtons id="o1" open cancellable stuck={false} confirmable />);
  expect(screen.getByRole("button", { name: "Confirm payment" })).toBeTruthy();
});

it("asks first, then confirms with the order id", async () => {
  const user = userEvent.setup();
  render(<OrderButtons id="o1" open cancellable stuck={false} confirmable />);
  await user.click(screen.getByRole("button", { name: "Confirm payment" }));
  expect(m.confirm).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Yes, I received it" }));
  await waitFor(() => expect(m.confirm).toHaveBeenCalledWith({ id: "o1" }));
});

it("backs out of the confirm step", async () => {
  const user = userEvent.setup();
  render(<OrderButtons id="o1" open cancellable stuck={false} confirmable />);
  await user.click(screen.getByRole("button", { name: "Confirm payment" }));
  await user.click(screen.getByRole("button", { name: "Not yet" }));
  expect(m.confirm).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Confirm payment" })).toBeTruthy();
});

it("offers closing as refunded only when the order allows it", () => {
  const name = { name: "Close as refunded" };
  const { rerender } = render(
    <OrderButtons id="o1" open cancellable={false} stuck={false} />,
  );
  expect(screen.queryByRole("button", name)).toBeNull();
  rerender(
    <OrderButtons id="o1" open cancellable={false} stuck={false} closable />,
  );
  expect(screen.getByRole("button", name)).toBeTruthy();
});

it("says to refund first before closing", async () => {
  const user = userEvent.setup();
  render(
    <OrderButtons id="o1" open cancellable={false} stuck={false} closable />,
  );
  await user.click(screen.getByRole("button", { name: "Close as refunded" }));
  expect(
    screen.getByText("Refund the vendor first. This does not move money."),
  ).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Keep order" }));
  expect(m.close).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Close as refunded" }));
  await user.click(screen.getByRole("button", { name: "Yes, I refunded it" }));
  await waitFor(() => expect(m.close).toHaveBeenCalledWith({ id: "o1" }));
});

it("offers only closing for an order part way through a close", () => {
  render(
    <OrderButtons
      id="o1"
      open
      cancellable={false}
      stuck={false}
      closeOnly
      closable
    />,
  );
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(
    screen.getByRole("button", { name: "Close as refunded" }),
  ).toBeInTheDocument();
});
