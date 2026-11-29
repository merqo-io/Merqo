// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const start = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/plan-orders", () => ({ startPlanOrderAction: start }));

import { PayByPayNowButton } from "./pay-by-paynow-button";

const assign = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("location", { assign });
});

async function clickPay() {
  render(<PayByPayNowButton planSlug="tier-a" />);
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "Pay by PayNow" }));
}

it("sends the vendor to the pay page", async () => {
  start.mockResolvedValue({ success: true, url: "https://pay.test/x" });
  await clickPay();
  await vi.waitFor(() =>
    expect(assign).toHaveBeenCalledWith("https://pay.test/x"),
  );
  expect(start).toHaveBeenCalledWith("tier-a");
});

it("shows the error the action returns", async () => {
  start.mockResolvedValue({ success: false, error: "Already active." });
  await clickPay();
  expect(await screen.findByText("Already active.")).toBeTruthy();
  expect(assign).not.toHaveBeenCalled();
});

it("shows a fallback when the action throws", async () => {
  start.mockRejectedValue(new Error("down"));
  await clickPay();
  expect(
    await screen.findByText(
      "Could not start the payment. Try again in a moment.",
    ),
  ).toBeTruthy();
});
