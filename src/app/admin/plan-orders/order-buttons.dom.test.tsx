// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const m = vi.hoisted(() => ({
  check: vi.fn(),
  retry: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("./actions", () => ({
  checkPlanOrderAction: m.check,
  retryPlanOrderGrantAction: m.retry,
  cancelPlanOrderAction: m.cancel,
}));

import { OrderButtons } from "./order-buttons";

beforeEach(() => {
  vi.clearAllMocks();
  m.check.mockResolvedValue({ success: true });
  m.retry.mockResolvedValue({ success: true });
  m.cancel.mockResolvedValue({ success: true });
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
