// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, beforeEach, vi } from "vitest";

const {
  requireMerqoTeamMock,
  hasActiveVendorAccessMock,
  getAvatarUrlMock,
  planOrdersEnabledMock,
} = vi.hoisted(() => ({
  requireMerqoTeamMock: vi.fn(),
  hasActiveVendorAccessMock: vi.fn(),
  getAvatarUrlMock: vi.fn(),
  planOrdersEnabledMock: vi.fn(),
}));

vi.mock("@/lib/team", () => ({
  requireMerqoTeam: requireMerqoTeamMock,
}));
vi.mock("@/lib/vendor", () => ({
  hasActiveVendorAccess: hasActiveVendorAccessMock,
}));
vi.mock("@/lib/account", () => ({
  getAvatarUrl: getAvatarUrlMock,
}));
vi.mock("@/lib/plan-orders/flag", () => ({
  planOrdersEnabled: planOrdersEnabledMock,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
}));

async function show(email: string | null = "team@merqo.io") {
  requireMerqoTeamMock.mockResolvedValue({
    user: { email, user_metadata: {} },
  });
  const { default: AdminLayout } = await import("./layout");
  return render(await AdminLayout({ children: <div>page content</div> }));
}

const tabs = () =>
  within(screen.getByRole("navigation", { name: "Admin sections" }))
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")]);

const TABS = [
  ["Overview", "/admin"],
  ["Vendors", "/admin/vendors"],
  ["Requests", "/admin/requests"],
  ["Products", "/admin/products"],
  ["Print jobs", "/admin/print-jobs"],
  ["Billing", "/admin/billing"],
  ["Plan orders", "/admin/plan-orders"],
  ["Feedback", "/admin/feedback"],
  ["Team", "/admin/team"],
  ["Activity", "/admin/activity"],
];

describe("AdminLayout", () => {
  beforeEach(() => {
    requireMerqoTeamMock.mockReset();
    hasActiveVendorAccessMock.mockReset().mockResolvedValue(false);
    getAvatarUrlMock.mockReset().mockReturnValue(null);
    planOrdersEnabledMock.mockReset().mockReturnValue(true);
  });

  it("renders every section as a tab, in order, with a footer and no sign-in link", async () => {
    await show();

    expect(tabs()).toEqual(TABS);
    const home = screen.getByRole("link", { name: "Merqo admin home" });
    expect(home).toHaveAttribute("href", "/admin");
    expect(home).toHaveClass("focus-visible:ring-2", "focus-visible:ring-ring");
    expect(home.className).not.toMatch(/ring-\[3px\]|ring-ring\/50/);
    expect(screen.getByText("page content")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Sign in →" }),
    ).not.toBeInTheDocument();
  });

  it("leaves out Plan orders while plan orders are off", async () => {
    planOrdersEnabledMock.mockReturnValue(false);

    await show();

    expect(tabs()).toEqual(TABS.filter(([label]) => label !== "Plan orders"));
  });

  it("keeps the account menu with sign out and the vendor dashboard link", async () => {
    hasActiveVendorAccessMock.mockResolvedValue(true);
    getAvatarUrlMock.mockReturnValue("https://x.supabase.co/avatar.png");

    const { container } = await show();

    expect(hasActiveVendorAccessMock).toHaveBeenCalledWith("team@merqo.io");
    expect(screen.getByText("team@merqo.io")).toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://x.supabase.co/avatar.png",
    );
    const user = userEvent.setup();
    await user.click(screen.getByText("team@merqo.io"));
    expect(
      screen.getByRole("menuitem", { name: /View vendor dashboard/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Sign out/ }),
    ).toBeInTheDocument();
  });

  it("skips the vendor access lookup when the user has no email", async () => {
    await show(null);

    expect(hasActiveVendorAccessMock).not.toHaveBeenCalled();
    // The menu trigger falls back to the initials placeholder.
    expect(screen.getByText("•")).toBeInTheDocument();
  });
});
