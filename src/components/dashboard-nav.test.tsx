// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DashboardNav } from "./dashboard-nav";
import type { ActionResult } from "@merqo/ui/kit-api";

const mocks = vi.hoisted(() => ({
  signOutAction: vi.fn(async () => {}),
  submitFeedbackAction: vi.fn<() => Promise<ActionResult>>(async () => ({
    success: true,
  })),
  submitSupportMessageAction: vi.fn<() => Promise<ActionResult>>(async () => ({
    success: true,
  })),
  toastError: vi.fn(),
  pathname: vi.fn(() => "/admin"),
}));
const toastErrorMock = mocks.toastError;

vi.mock("@/app/actions/auth", () => ({
  signOutAction: mocks.signOutAction,
}));
vi.mock("@/app/actions/feedback", () => ({
  submitFeedbackAction: mocks.submitFeedbackAction,
}));
vi.mock("@/app/actions/support", () => ({
  submitSupportMessageAction: mocks.submitSupportMessageAction,
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname() }));

// Decorations follow the calendar, so the clock is pinned: ORDINARY_DAY by
// default, CHRISTMAS_DAY where a run is wanted.
const ORDINARY_DAY = new Date("2027-04-15T04:00:00Z");
const CHRISTMAS_DAY = new Date("2026-12-10T04:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ORDINARY_DAY);
});

afterEach(() => {
  vi.useRealTimers();
});

const LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/vendors", label: "Vendors" },
];

// Most cases here exercise the account menu the nav carries, so this keeps
// each render down to the props those cases care about.
function AccountMenu(props: {
  accountLabel?: string;
  avatarUrl?: string | null;
  switchTo?: { href: string; label: string };
}) {
  return (
    <DashboardNav
      homeHref="/admin"
      homeLabel="merqo admin home"
      navLinks={LINKS}
      accountLabel=""
      {...props}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.signOutAction.mockResolvedValue(undefined);
  mocks.submitFeedbackAction.mockResolvedValue({ success: true });
  mocks.submitSupportMessageAction.mockResolvedValue({ success: true });
  mocks.pathname.mockReturnValue("/admin");
});

describe("DashboardNav", () => {
  it("links the wordmark home and shows the optional badge beside it", () => {
    render(
      <DashboardNav
        accountLabel="team@merqo.io"
        homeHref="/admin"
        homeLabel="merqo admin home"
        badge="Admin"
        navLinks={LINKS}
      />,
    );
    const home = screen.getByRole("link", { name: "merqo admin home" });
    expect(home).toHaveAttribute("href", "/admin");
    expect(home).toHaveTextContent("Admin");
    expect(home).toHaveClass("focus-visible:ring-2", "focus-visible:ring-ring");
    expect(home.className).not.toMatch(/ring-\[3px\]|ring-ring\/50/);
  });

  it("switches to the inline links at the collapseBelow breakpoint", () => {
    const { container } = render(
      <DashboardNav
        accountLabel="team@merqo.io"
        homeHref="/admin"
        homeLabel="home"
        navLinks={LINKS}
        collapseBelow="xl"
      />,
    );
    expect(container.querySelector(".xl\\:flex")).toBeInTheDocument();
    expect(container.querySelector(".xl\\:hidden")).toBeInTheDocument();
    expect(container.querySelector(".sm\\:flex")).not.toBeInTheDocument();
  });

  it("collapses below sm when collapseBelow is omitted", () => {
    const { container } = render(
      <DashboardNav
        homeHref="/admin"
        homeLabel="home"
        navLinks={LINKS}
        accountLabel="team@merqo.io"
      />,
    );
    expect(container.querySelector(".sm\\:flex")).toBeInTheDocument();
    expect(container.querySelector(".xl\\:flex")).not.toBeInTheDocument();
  });

  it("marks only the home link current on the exact home path", () => {
    render(<AccountMenu />);
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Vendors" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("marks a section link current by prefix on a nested route, not home", () => {
    mocks.pathname.mockReturnValue("/admin/vendors/someone@example.com");
    render(<AccountMenu />);
    expect(screen.getByRole("link", { name: "Vendors" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("lists the kits to switch to in the account menu", async () => {
    const user = userEvent.setup();
    render(
      <DashboardNav
        homeHref="/dashboard"
        homeLabel="merqo dashboard home"
        navLinks={[{ href: "/dashboard", label: "Dashboard" }]}
        accountLabel="vendor@business.sg"
        switchKits={[{ label: "qkit", href: "https://qkit.merqo.io" }]}
      />,
    );
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: "Switch products" }));
    expect(
      await screen.findByRole("menuitem", { name: "qkit" }),
    ).toHaveAttribute("href", "https://qkit.merqo.io");
  });
});

describe("AccountMenu", () => {
  it("shows the account label as the trigger subtitle, not a placeholder", () => {
    render(<AccountMenu accountLabel="team@merqo.io" avatarUrl={null} />);
    expect(screen.getByText("team@merqo.io")).toBeInTheDocument();
  });

  it("falls back to the • initials avatar when there is no email", () => {
    render(<AccountMenu accountLabel="" avatarUrl={null} />);
    expect(screen.getByText("•")).toBeInTheDocument();
  });

  it("renders an image avatar when avatarUrl is provided", () => {
    const { container } = render(
      <AccountMenu
        accountLabel="vendor@business.sg"
        avatarUrl="https://lh3.googleusercontent.com/a/pic.jpg"
      />,
    );
    // @merqo/ui's AccountMenu renders the avatar with alt="" (decorative —
    // the trigger's own aria-label already announces "Account menu"), which
    // strips it from the accessibility tree, so query it directly rather
    // than by role.
    const img = container.querySelector("img");
    expect(img).toHaveAttribute(
      "src",
      "https://lh3.googleusercontent.com/a/pic.jpg",
    );
  });

  it("the Profile link points at /dashboard/profile, which redirects to Merqo's real /profile route", async () => {
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="team@merqo.io" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));

    expect(screen.getByRole("menuitem", { name: "Profile" })).toHaveAttribute(
      "href",
      "/dashboard/profile",
    );
  });

  it("account menu has Profile, Get help, Feedback, Theme (in that order), then Sign out — no Plan item", async () => {
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="team@merqo.io" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));

    const menuItems = screen.getAllByRole("menuitem");
    expect(menuItems.map((item) => item.textContent)).toEqual([
      "Profile",
      "Get help",
      "Feedback",
      "Theme · System",
      "Text size · 100%",
      "Sign out",
    ]);
  });

  it("account menu shows the Preferences label and Text size submenu", async () => {
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="team@merqo.io" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));

    expect(screen.getByText("Preferences")).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Text size · 100%" }),
    ).toBeInTheDocument();
  });

  it("renders the optional switch link as an extra menu item", async () => {
    const user = userEvent.setup();
    render(
      <AccountMenu
        accountLabel="vendor@business.sg"
        avatarUrl={null}
        switchTo={{ href: "/admin", label: "Go to admin" }}
      />,
    );
    await user.click(screen.getByRole("button", { name: /account menu/i }));

    expect(
      screen.getByRole("menuitem", { name: "Go to admin" }),
    ).toHaveAttribute("href", "/admin");
  });

  it("omits the switch link when switchTo is not passed", async () => {
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="vendor@business.sg" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));

    expect(
      screen.queryByRole("menuitem", { name: "Go to admin" }),
    ).not.toBeInTheDocument();
  });

  it("opening Feedback and submitting calls submitFeedbackAction with the picked NPS score", async () => {
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="vendor@business.sg" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: "Feedback" }));

    await user.click(screen.getByRole("radio", { name: "9" }));
    await user.type(screen.getByLabelText("Message"), "Love the board");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(mocks.submitFeedbackAction).toHaveBeenCalledWith({
      nps: 9,
      message: "Love the board",
    });
  });

  it("a failed feedback submit surfaces an inline error, not a silent failure", async () => {
    mocks.submitFeedbackAction.mockResolvedValue({
      success: false,
      error: "Thanks — you've already sent feedback.",
    });
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="vendor@business.sg" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: "Feedback" }));

    await user.click(screen.getByRole("radio", { name: "5" }));
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText("Thanks — you've already sent feedback."),
    ).toBeInTheDocument();
  });

  it("opening Get help submits the selected billing category", async () => {
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="vendor@business.sg" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: "Get help" }));

    await user.click(screen.getByRole("radio", { name: "Billing" }));
    await user.type(screen.getByLabelText("Message"), "Can't view invoice");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(mocks.submitSupportMessageAction).toHaveBeenCalledWith({
      category: "billing",
      body: "Can't view invoice",
    });
  });

  it("signing out calls signOutAction", async () => {
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="team@merqo.io" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect(mocks.signOutAction).toHaveBeenCalled();
  });

  it("signing out treats the redirect() control-flow error as navigation, not a toast", async () => {
    const redirectError = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;push;/login;307;",
    });
    mocks.signOutAction.mockRejectedValue(redirectError);
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="team@merqo.io" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    await waitFor(() => expect(mocks.signOutAction).toHaveBeenCalled());
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it("a genuine sign-out failure still surfaces an error toast", async () => {
    mocks.signOutAction.mockRejectedValue(new Error("Network error"));
    const user = userEvent.setup();
    render(<AccountMenu accountLabel="team@merqo.io" avatarUrl={null} />);
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    await waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith("Network error"),
    );
  });
});

describe("DashboardNav festive decorations", () => {
  beforeEach(() => {
    vi.setSystemTime(CHRISTMAS_DAY);
  });

  // Only the vendor layout passes `now`; the admin console leaves it out.
  const openMenu = async (now?: string) => {
    const user = userEvent.setup();
    const view = render(
      <DashboardNav
        accountLabel="Kopi & Co"
        homeHref="/dashboard"
        homeLabel="merqo dashboard home"
        navLinks={LINKS}
        now={now}
      />,
    );
    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("button", { name: /account menu/i }),
    });
    return view;
  };
  const row = () =>
    screen.queryByRole("menuitem", { name: /Festive decorations/ });

  it("offers the choice and hangs the ornament during a run", async () => {
    const { container } = await openMenu(CHRISTMAS_DAY.toISOString());

    expect(row()).toHaveTextContent("Subtle");
    expect(container.querySelector(".festive-beside")).not.toBeNull();
  });

  it("offers nothing outside a run", async () => {
    vi.setSystemTime(ORDINARY_DAY);
    const { container } = await openMenu(ORDINARY_DAY.toISOString());

    expect(screen.getByRole("menuitem", { name: /Theme/ })).toBeInTheDocument();
    expect(row()).toBeNull();
    expect(container.querySelector(".festive-beside")).toBeNull();
  });

  it("stays plain for the admin console, even during a run", async () => {
    const { container } = await openMenu();

    expect(screen.getByRole("menuitem", { name: /Theme/ })).toBeInTheDocument();
    expect(row()).toBeNull();
    expect(container.querySelector(".festive-beside")).toBeNull();
  });
});
