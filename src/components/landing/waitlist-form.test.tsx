// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const join = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/waitlist", () => ({ joinKitWaitlist: join }));
import { WaitlistForm } from "./waitlist-form";

it("shows the pending label and disables the button while joining", async () => {
  join.mockReturnValue(new Promise(() => {}));
  render(
    <WaitlistForm kits={[{ slug: "qkit", name: "qkit" }]} initialSlug="qkit" />,
  );
  fireEvent.change(screen.getByLabelText(/email/i), {
    target: { value: "a@business.sg" },
  });
  fireEvent.click(screen.getByRole("button", { name: /join/i }));
  expect(
    await screen.findByRole("button", { name: "Joining…" }),
  ).toBeDisabled();
});

it("renders the kit select and the opt-in checkbox as form controls", () => {
  const { container } = render(
    <WaitlistForm kits={[{ slug: "qkit", name: "qkit" }]} initialSlug="qkit" />,
  );
  expect(screen.getByRole("combobox", { name: "Kit" })).toBeInTheDocument();
  expect(container.querySelector('select[name="slug"]')).toHaveValue("qkit");
  expect(screen.getByRole("checkbox")).not.toBeChecked();
});
