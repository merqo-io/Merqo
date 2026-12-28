// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";

const mocks = vi.hoisted(() => ({
  setCap: vi.fn(),
  record: vi.fn(),
  remove: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("./payment-actions", () => ({
  setRevenueCapAction: mocks.setCap,
  recordPaymentAction: mocks.record,
  deletePaymentAction: mocks.remove,
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.success, error: mocks.error },
}));

import {
  finishClosing,
  holdDialogsWhileClosing,
} from "../../../../test/closing-dialog";
import { PaymentForm } from "./payment-form";
import { PaymentList } from "./payment-list";
import { RevenueCapForm } from "./revenue-form";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.setCap.mockResolvedValue({ success: true });
  mocks.record.mockResolvedValue({ success: true });
  mocks.remove.mockResolvedValue({ success: true });
});

describe("RevenueCapForm", () => {
  it("saves the typed cap and window", async () => {
    const user = userEvent.setup();
    render(
      <RevenueCapForm
        capDollars=""
        windowStart={null}
        defaultWindowStart="2026-01-01"
      />,
    );
    await user.type(screen.getByLabelText("Cap (S$)"), "1234.56");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mocks.setCap).toHaveBeenCalledWith({
        cap: "1234.56",
        windowStart: "",
      }),
    );
    expect(mocks.success).toHaveBeenCalled();
  });

  it("clears the cap", async () => {
    const user = userEvent.setup();
    render(
      <RevenueCapForm
        capDollars="50.00"
        windowStart="2026-02-01"
        defaultWindowStart="2026-01-01"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Clear cap" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Clear cap",
      }),
    );
    await waitFor(() =>
      expect(mocks.setCap).toHaveBeenCalledWith({
        cap: "",
        windowStart: "2026-02-01",
      }),
    );
  });

  it("shows the error when saving fails", async () => {
    mocks.setCap.mockResolvedValue({ success: false, error: "nope" });
    const user = userEvent.setup();
    render(
      <RevenueCapForm
        capDollars="5"
        windowStart={null}
        defaultWindowStart="2026-01-01"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith("nope"));
  });
});

describe("PaymentForm", () => {
  const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("button", { name: "Record payment" }),
    });
    return screen.findByRole("alertdialog");
  };
  const confirm = (
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
  ) =>
    user.click(within(dialog).getByRole("button", { name: "Record payment" }));

  it("keeps the button off until the vendor and amount are valid", async () => {
    const user = userEvent.setup();
    render(<PaymentForm today="2026-03-01" />);
    const button = screen.getByRole("button", { name: "Record payment" });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Amount (S$)"), "5");
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Vendor email"), "v@t.sg");
    expect(button).toBeEnabled();
    await user.type(screen.getByLabelText("Amount (S$)"), ".999");
    expect(button).toBeDisabled();
  });

  it("restates the payment before anything is saved", async () => {
    const user = userEvent.setup();
    render(<PaymentForm fixedEmail="v@t.sg" today="2026-03-01" />);
    await user.type(screen.getByLabelText("Amount (S$)"), "1234.5");
    const dialog = await openDialog(user);
    expect(dialog).toHaveTextContent(
      "Record S$1,234.50 received from v@t.sg on 1 Mar 2026 by PayNow.",
    );
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("records a payment and clears the amount", async () => {
    const user = userEvent.setup();
    render(<PaymentForm today="2026-03-01" />);
    await user.type(screen.getByLabelText("Vendor email"), "v@t.sg");
    await user.type(screen.getByLabelText("Amount (S$)"), "12.50");
    await user.click(screen.getByRole("combobox", { name: "Method" }));
    await user.click(await screen.findByRole("option", { name: "Other" }));
    await user.type(screen.getByLabelText("Reference"), "r1");
    await confirm(user, await openDialog(user));
    await waitFor(() =>
      expect(mocks.record).toHaveBeenCalledWith({
        email: "v@t.sg",
        amount: "12.50",
        date: "2026-03-01",
        method: "other",
        reference: "r1",
        note: "",
      }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Amount (S$)")).toHaveValue(""),
    );
    expect(mocks.success).toHaveBeenCalledWith("Payment recorded");
  });

  it("closes after a recorded payment without calling it unavailable", async () => {
    holdDialogsWhileClosing();
    const user = userEvent.setup();
    // Strict mode mounts effects twice, which must not count as a close.
    render(
      <StrictMode>
        <PaymentForm fixedEmail="v@t.sg" today="2026-03-01" />
      </StrictMode>,
    );
    await user.type(screen.getByLabelText("Amount (S$)"), "5");
    const dialog = await openDialog(user);
    await confirm(user, dialog);
    await waitFor(() => expect(dialog).toHaveAttribute("data-state", "closed"));

    expect(
      screen.queryByText("This action is no longer available."),
    ).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent("Record S$5.00 received from v@t.sg");
    await confirm(user, dialog);
    expect(mocks.record).toHaveBeenCalledTimes(1);

    finishClosing();
    await waitFor(() =>
      expect(screen.getByLabelText("Amount (S$)")).toHaveValue(""),
    );
    expect(
      screen.getByRole("button", { name: "Record payment" }),
    ).toBeDisabled();

    await user.type(screen.getByLabelText("Amount (S$)"), "7");
    await confirm(user, await openDialog(user));
    expect(mocks.record).toHaveBeenCalledTimes(2);
  });

  it("shows the error and keeps the values when recording fails", async () => {
    mocks.record.mockResolvedValue({ success: false, error: "nope" });
    const user = userEvent.setup();
    render(<PaymentForm fixedEmail="v@t.sg" today="2026-03-01" />);
    expect(screen.queryByLabelText("Vendor email")).toBeNull();
    await user.type(screen.getByLabelText("Amount (S$)"), "1");
    await user.type(screen.getByLabelText("Note"), "hi");
    const dialog = await openDialog(user);
    await confirm(user, dialog);
    expect(await within(dialog).findByText("nope")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Amount (S$)")).toHaveValue("1");
    expect(screen.getByLabelText("Note")).toHaveValue("hi");
  });
});

describe("PaymentList", () => {
  const row = {
    id: "5f0d2f0e-8c3b-4c53-9c7e-0b0f5d3e9a11",
    vendorEmail: "v@t.sg",
    amountCents: 123456,
    receivedOn: "2026-03-01",
    method: "bank_transfer" as const,
    reference: "ref-1",
    note: null,
  };

  it("lists a payment with its vendor, method and reference", () => {
    render(<PaymentList payments={[row]} showVendor />);
    expect(screen.getByText("S$1,234.56")).toBeInTheDocument();
    expect(screen.getByText("Bank transfer")).toBeInTheDocument();
    expect(screen.getByText("v@t.sg")).toBeInTheDocument();
    expect(screen.getByText("ref-1")).toBeInTheDocument();
  });

  it("names a payment whose vendor was removed", () => {
    render(
      <PaymentList payments={[{ ...row, vendorEmail: null }]} showVendor />,
    );
    expect(screen.getByText("Removed vendor")).toBeInTheDocument();
  });

  it("shows an empty state", () => {
    render(<PaymentList payments={[]} showVendor={false} />);
    expect(screen.getByText("No payments recorded yet.")).toBeInTheDocument();
  });

  it.each([
    ["the vendor's email", "v@t.sg", "v@t.sg"],
    ["the amount when there is no email", null, "S$1,234.56"],
  ])("deletes only with a reason and %s typed", async (_, email, phrase) => {
    const user = userEvent.setup();
    render(
      <PaymentList
        payments={[{ ...row, vendorEmail: email }]}
        showVendor={false}
      />,
    );
    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("button", { name: "Delete payment" }),
    });
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "Your reason is saved with this action in the activity log.",
    );
    const button = within(dialog).getByRole("button", { name: "Delete" });
    expect(button).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Reason"), "entered twice");
    expect(button).toBeDisabled();
    await user.type(
      within(dialog).getByLabelText(`Type ${phrase} to confirm`),
      phrase,
    );
    await user.click(button);
    await waitFor(() =>
      expect(mocks.remove).toHaveBeenCalledWith({
        id: row.id,
        email: undefined,
        reason: "entered twice",
      }),
    );
  });
});
