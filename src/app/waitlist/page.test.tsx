// @vitest-environment jsdom
import { beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/supabase/server", () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
  }),
}));
const spotsMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/entitlements/founder-spots", () => ({
  getFounderSpotsLeft: spotsMock,
}));
vi.mock("@/lib/landing-nav-user", () => ({
  getLandingNavUser: vi.fn().mockResolvedValue({ name: "My Stall" }),
}));
vi.mock("@/components/landing/nav", () => ({
  Nav: ({ user }: { user: { name: string } | null }) => (
    <span data-testid="nav-label">{user?.name}</span>
  ),
}));
vi.mock("@/components/landing/footer", () => ({ Footer: () => null }));
vi.mock("@/app/actions/waitlist", () => ({ joinKitWaitlist: vi.fn() }));

import WaitlistPage from "./page";

async function selected(kit?: string | string[]) {
  const { container } = render(
    await WaitlistPage({ searchParams: Promise.resolve({ kit }) }),
  );
  return container.querySelector<HTMLSelectElement>('select[name="slug"]')!
    .value;
}

describe("WaitlistPage", () => {
  beforeEach(() => spotsMock.mockResolvedValue(null));

  it("says limited spots without a number while spots remain", async () => {
    spotsMock.mockResolvedValue(14);
    await selected();
    expect(screen.getByText("Limited spots")).toBeInTheDocument();
    expect(screen.queryByText(/spots left|of 20/)).not.toBeInTheDocument();
  });

  it("says the spots are full at zero", async () => {
    spotsMock.mockResolvedValue(0);
    await selected();
    expect(screen.getByText("Founder spots are full")).toBeInTheDocument();
    expect(screen.queryByText("Limited spots")).not.toBeInTheDocument();
  });

  it("renders without a counter when the count is unavailable", async () => {
    await selected();
    expect(screen.queryByText(/founder spots/)).not.toBeInTheDocument();
    expect(screen.getByText("Founding merchant offer")).toBeInTheDocument();
  });

  it("passes the stall-name nav user to the nav", async () => {
    await selected();
    expect(screen.getByTestId("nav-label")).toHaveTextContent("My Stall");
  });

  it("preselects an early-access kit from ?kit=", async () => {
    expect(await selected("paykit")).toBe("paykit");
  });

  it("preselects nothing for QKit, junk or a missing param", async () => {
    expect(await selected("qkit")).toBe("");
    cleanup();
    expect(await selected("nope")).toBe("");
    cleanup();
    expect(await selected()).toBe("");
  });

  it("preselects the first valid value of a repeated ?kit=", async () => {
    expect(await selected(["loopkit", "paykit"])).toBe("loopkit");
    cleanup();
    expect(await selected(["nope", "paykit"])).toBe("");
  });

  it("lists only early-access kits and shows the consent copy", async () => {
    await selected("stockkit");
    const options = Array.from(
      document.querySelectorAll<HTMLOptionElement>(
        'select[name="slug"] option',
      ),
    ).map((o) => o.value);
    expect(options).toEqual(["loopkit", "paykit", "stockkit", "printkit"]);
    expect(
      screen.getByText("We may email you about this kit."),
    ).toBeInTheDocument();
  });

  it("shows an unticked, separate general-updates checkbox", async () => {
    await selected("stockkit");
    const box = screen.getByRole("checkbox", {
      name: "Also send me occasional merqo updates.",
    });
    expect(box).toHaveAttribute("aria-checked", "false");
    expect(
      document.querySelector('input[name="updatesOptIn"]'),
    ).toBeInTheDocument();
  });

  it("shows the founding merchant offer without payment details", async () => {
    await selected("stockkit");
    const block = screen
      .getByRole("heading", { name: "Founding merchant offer" })
      .closest("section")!;
    expect(block).toHaveTextContent("Try Pro free for 30 days.");
    expect(block).toHaveTextContent("S$14.90 a month");
    expect(block).toHaveTextContent("locked in while you stay subscribed");
    expect(block).not.toHaveTextContent(/first 20|for life/);
    expect(block).toHaveTextContent("Nothing to pay today");
    expect(block).toHaveTextContent("Free stays free");
    expect(block).not.toHaveTextContent(/pilot/i);
    expect(block).not.toHaveTextContent("sole trader");
    expect(block).not.toHaveTextContent("becomes a company");
    expect(block).not.toHaveTextContent("PayNow");
    expect(block).not.toHaveTextContent(/S\$199|S\$19\.90/);
  });

  it("keeps the founding offer conditional on paid plans", async () => {
    await selected("stockkit");
    const block = screen
      .getByRole("heading", { name: "Founding merchant offer" })
      .closest("section")!;
    expect(block).not.toHaveTextContent("We have 20 founding merchant spots");
    expect(block).not.toHaveTextContent("before any charge");
  });
});
