// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { renderToString } from "react-dom/server";

const {
  requireVendorSessionMock,
  maybeSingleMock,
  stampTourSeenMock,
  getProfileMock,
} = vi.hoisted(() => ({
  getProfileMock: vi.fn(),
  requireVendorSessionMock: vi.fn(),
  maybeSingleMock: vi.fn(),
  stampTourSeenMock: vi.fn(async () => {}),
}));

vi.mock("@/lib/vendor", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/vendor")>();
  return { ...actual, requireVendorSession: requireVendorSessionMock };
});

vi.mock("@/lib/merqo-vendor-profile", () => ({
  getOrCreateVendorProfile: getProfileMock,
}));

vi.mock("@/lib/tour-prefs", () => ({
  stampTourSeen: stampTourSeenMock,
}));

// DashboardTour reads dashboard_prefs directly off the RLS-scoped client, and
// (since it now stamps tour-seen on mount rather than on tour completion)
// also calls markTourSeen's own auth.getUser() as soon as it auto-runs.
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: maybeSingleMock }),
      }),
    }),
  }),
}));

// DashboardTour (rendered by the layout) calls next/navigation's
// usePathname/useRouter — needs a mount context this test doesn't have.
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn() }),
}));

import DashboardLayout from "./layout";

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

describe("DashboardLayout", () => {
  beforeEach(() => {
    maybeSingleMock.mockReset().mockResolvedValue({ data: null });
    stampTourSeenMock.mockClear();
    getProfileMock.mockReset().mockResolvedValue({ stall_name: "Kopi & Co" });
  });

  it("labels the account menu with the stall name", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });

    render(await DashboardLayout({ children: <p>content</p> }));

    expect(screen.getByText("Kopi & Co")).toBeInTheDocument();
    expect(screen.queryByText("vendor@business.sg")).not.toBeInTheDocument();
  });

  it("falls back to the email local part when the stall name is blank", async () => {
    getProfileMock.mockResolvedValue({ stall_name: "   " });
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });

    render(await DashboardLayout({ children: <p>content</p> }));

    expect(screen.getByText("vendor")).toBeInTheDocument();
    expect(screen.queryByText("vendor@business.sg")).not.toBeInTheDocument();
  });

  it("links the logo to /dashboard and renders the account menu", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });

    render(await DashboardLayout({ children: <p>content</p> }));

    expect(
      screen.getByRole("link", { name: /merqo dashboard home/i }),
    ).toHaveAttribute("href", "/dashboard");
    expect(
      screen.getByRole("button", { name: "Account menu" }),
    ).toBeInTheDocument();
    expect(screen.getByText("content")).toBeInTheDocument();
  });

  it("ends with the footer, without a sign-in link", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });

    render(await DashboardLayout({ children: <p>content</p> }));

    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Sign in →" }),
    ).not.toBeInTheDocument();
  });

  it("gives the account menu a kit switcher", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });

    render(await DashboardLayout({ children: <p>content</p> }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Account menu" }));
    expect(
      screen.getByRole("menuitem", { name: "Switch products" }),
    ).toBeInTheDocument();
  });

  it("shows the admin switch link for a team member", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "team-1", email: "team@merqo.io" },
      isTeam: true,
      links: [],
    });

    render(await DashboardLayout({ children: <p>content</p> }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Account menu" }));
    expect(
      screen.getByRole("menuitem", { name: "Go to admin" }),
    ).toHaveAttribute("href", "/admin");
  });

  it("renders the DashboardTour replay button, threading dashboard_prefs.tour_seen_at as seen", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });
    maybeSingleMock.mockResolvedValue({
      data: { tour_seen_at: "2026-08-01T00:00:00.000Z" },
    });

    render(await DashboardLayout({ children: <p>content</p> }));

    expect(
      screen.getByRole("button", { name: /replay onboarding tour/i }),
    ).toBeInTheDocument();
  });

  it("durably stamps tour_seen_at during its own render when unset", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });
    maybeSingleMock.mockResolvedValue({ data: { tour_seen_at: null } });

    render(await DashboardLayout({ children: <p>content</p> }));

    expect(stampTourSeenMock).toHaveBeenCalledWith(expect.anything(), "v1");
  });

  it("durably stamps tour_seen_at when no dashboard_prefs row exists yet", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });
    maybeSingleMock.mockResolvedValue({ data: null });

    render(await DashboardLayout({ children: <p>content</p> }));

    expect(stampTourSeenMock).toHaveBeenCalledWith(expect.anything(), "v1");
  });

  it("does not re-stamp once the tour has already been seen", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });
    maybeSingleMock.mockResolvedValue({
      data: { tour_seen_at: "2026-08-01T00:00:00.000Z" },
    });

    render(await DashboardLayout({ children: <p>content</p> }));

    expect(stampTourSeenMock).not.toHaveBeenCalled();
  });
});

describe("DashboardLayout festive decorations", () => {
  // jsdom has no matchMedia, which the festive strip reads to size itself.
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: false })),
    );
    vi.setSystemTime(CHRISTMAS_DAY);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    maybeSingleMock.mockReset().mockResolvedValue({ data: null });
    getProfileMock.mockReset().mockResolvedValue({ stall_name: "Kopi & Co" });
    requireVendorSessionMock.mockResolvedValue({
      user: { id: "v1", email: "vendor@business.sg" },
      isTeam: false,
      links: [],
    });
  });

  const page = () => DashboardLayout({ children: <p>content</p> });

  it("puts the strip between the nav and main, and the pattern last in main", async () => {
    const { container } = render(await page());

    const main = container.querySelector("main")!;
    expect(main.previousElementSibling).toHaveAttribute(
      "data-festive",
      "strip",
    );
    expect(main.lastElementChild).toHaveAttribute("data-festive", "backdrop");
    expect(main).toHaveClass("flex", "flex-col", "w-full", "print:block");
  });

  it("hangs the ornament beside the wordmark, outside the link's hover fade", async () => {
    const { container } = render(await page());

    const motif = container.querySelector("header .festive-beside")!;
    expect(motif).not.toBeNull();
    expect(motif.closest("a")).toBeNull();
  });

  it("includes the decorations in the server HTML", async () => {
    const html = renderToString(await page());

    expect(html).toContain('data-festive="strip"');
    expect(html).toContain('data-festive="backdrop"');
    expect(html).toContain("festive-beside");
  });

  it("renders nothing festive outside a run", async () => {
    vi.setSystemTime(ORDINARY_DAY);
    const { container } = render(await page());

    expect(
      container.querySelector("[data-festive], .festive-beside"),
    ).toBeNull();
    expect(container.querySelector("main")!.childElementCount).toBe(1);
  });
});
