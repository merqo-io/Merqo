// @vitest-environment jsdom
import { KITS } from "@/lib/kits";
import DashboardPage from "./page";
import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TooltipProvider } from "@merqo/ui/primitives";

const {
  requireVendorSessionMock,
  syncVendorKitsMock,
  listLiveProductsMock,
  listPushOnlyProductsMock,
  fetchVendorMetricsMock,
} = vi.hoisted(() => ({
  requireVendorSessionMock: vi.fn(),
  syncVendorKitsMock: vi.fn(),
  listLiveProductsMock: vi.fn(),
  listPushOnlyProductsMock: vi.fn(),
  fetchVendorMetricsMock: vi.fn(),
}));

vi.mock("@/lib/vendor", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/vendor")>();
  return {
    ...actual,
    requireVendorSession: requireVendorSessionMock,
  };
});

vi.mock("./plan-orders-section", () => ({ PlanOrdersSection: () => null }));
vi.mock("@/lib/vendor-sync", () => ({
  syncVendorKits: syncVendorKitsMock,
}));

vi.mock("@/lib/products", () => ({
  listLiveProducts: listLiveProductsMock,
  listPushOnlyProducts: listPushOnlyProductsMock,
}));

vi.mock("@/lib/vendor-metrics-client", () => ({
  fetchVendorMetrics: fetchVendorMetricsMock,
}));

// ActivateKitsButton (rendered for every "Ready to add" kit) calls
// next/navigation's useRouter — needs a mount context this test doesn't have.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const printkitRow = {
  slug: "printkit",
  name: "printkit",
  app_url: "https://printkit.merqo.io",
  metrics_url: null,
  metrics_secret: "s3",
  provision_secret: null,
};

const printMetrics = {
  ok: true,
  slug: "printkit",
  data: {
    product: "printkit",
    generated_at: "2026-07-26T00:00:00.000Z",
    metrics: [{ key: "prints_7d", label: "Prints (7d)", value: "17" }],
  },
};

/** Signs in a vendor with these links; only printkit answers with `result`. */
async function renderWithPrintkit(
  links: { product_slug: string; status: string; plan: string | null }[],
  result: unknown = printMetrics,
) {
  requireVendorSessionMock.mockResolvedValue({
    user: { email: "vendor@business.sg" },
    isTeam: false,
    links,
  });
  syncVendorKitsMock.mockResolvedValue(links);
  fetchVendorMetricsMock.mockImplementation(async (kit: { slug: string }) =>
    kit.slug === "printkit" ? result : { ok: false, slug: kit.slug },
  );
  return render(<TooltipProvider>{await DashboardPage()}</TooltipProvider>);
}

const qkitLink = { product_slug: "qkit", status: "active", plan: "free" };

const openPrintKit = () =>
  screen.queryByRole("link", { name: "Open PrintKit" });

const cards = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-tour="kit-cards"]')!;

describe("DashboardPage", () => {
  beforeEach(() => {
    requireVendorSessionMock.mockReset();
    syncVendorKitsMock.mockReset();
    listLiveProductsMock.mockReset();
    listLiveProductsMock.mockResolvedValue([
      {
        slug: "qkit",
        name: "qkit",
        app_url: "https://qkit.vercel.app",
        metrics_url: null,
        metrics_secret: null,
        provision_secret: "p1",
      },
      {
        slug: "loopkit",
        name: "loopkit",
        app_url: "https://loopkit.vercel.app",
        metrics_url: null,
        metrics_secret: null,
        provision_secret: "p2",
      },
    ]);
    listPushOnlyProductsMock.mockReset();
    listPushOnlyProductsMock.mockResolvedValue([printkitRow]);
    fetchVendorMetricsMock
      .mockReset()
      .mockImplementation(async (kit: { slug: string }) => ({
        ok: false,
        slug: kit.slug,
      }));
  });

  it("re-syncs vendor kits on load so a kit added elsewhere shows up without a fresh login", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { email: "vendor@business.sg" },
      isTeam: false,
      links: [{ product_slug: "qkit", status: "active", plan: "free" }],
    });
    // The vendor signed up on paykit directly — merqo's own vendor_links
    // row doesn't know about it yet until a sync runs.
    syncVendorKitsMock.mockResolvedValue([
      { product_slug: "qkit", status: "active", plan: "free" },
      { product_slug: "paykit", status: "active", plan: "free" },
    ]);

    render(<TooltipProvider>{await DashboardPage()}</TooltipProvider>);

    expect(syncVendorKitsMock).toHaveBeenCalledWith("vendor@business.sg");
    expect(screen.getByText("PayKit")).toBeInTheDocument();
    expect(
      screen.queryByText("Add PayKit", { exact: false }),
    ).not.toBeInTheDocument();
  });

  it("still renders when the vendor has no email (never syncs or fetches metrics)", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { email: null },
      isTeam: false,
      links: [{ product_slug: "qkit", status: "active", plan: "free" }],
    });

    render(<TooltipProvider>{await DashboardPage()}</TooltipProvider>);

    expect(syncVendorKitsMock).not.toHaveBeenCalled();
    expect(fetchVendorMetricsMock).not.toHaveBeenCalled();
    expect(screen.getByText("QKit")).toBeInTheDocument();
  });

  it("shows a Needs your attention section for a needs_setup kit", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { email: "vendor@business.sg" },
      isTeam: false,
      links: [
        { product_slug: "qkit", status: "active", plan: "free" },
        { product_slug: "paykit", status: "needs_setup", plan: null },
      ],
    });
    syncVendorKitsMock.mockResolvedValue([
      { product_slug: "qkit", status: "active", plan: "free" },
      { product_slug: "paykit", status: "needs_setup", plan: null },
    ]);

    render(<TooltipProvider>{await DashboardPage()}</TooltipProvider>);

    // The old standalone "Finish setup" section heading was merged into a
    // single urgency-ordered "Needs your attention" band; the CTA link inside
    // it still reads "Finish setup".
    expect(
      screen.getByRole("heading", { name: "Needs your attention · 1" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Finish setup" })).toHaveAttribute(
      "href",
      expect.stringContaining("/dashboard/config"),
    );
  });

  it("states how many of the kits the vendor has connected", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { email: "vendor@business.sg" },
      isTeam: false,
      links: [{ product_slug: "qkit", status: "active", plan: "free" }],
    });
    syncVendorKitsMock.mockResolvedValue([
      { product_slug: "qkit", status: "active", plan: "free" },
    ]);

    render(<TooltipProvider>{await DashboardPage()}</TooltipProvider>);

    expect(
      screen.getByText(`1 of ${KITS.length} kits connected`, {
        exact: false,
      }),
    ).toBeInTheDocument();
  });

  it("fetches and renders real vendor metrics for an active kit found in the registry", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { email: "vendor@business.sg" },
      isTeam: false,
      links: [{ product_slug: "qkit", status: "active", plan: "free" }],
    });
    syncVendorKitsMock.mockResolvedValue([
      { product_slug: "qkit", status: "active", plan: "free" },
    ]);
    listLiveProductsMock.mockResolvedValue([
      {
        slug: "qkit",
        name: "qkit",
        app_url: "https://qkit.merqo.io",
        metrics_url: null,
        metrics_secret: "s",
      },
    ]);
    fetchVendorMetricsMock.mockImplementation(async (kit: { slug: string }) =>
      kit.slug === "qkit"
        ? {
            ok: true,
            slug: "qkit",
            data: {
              product: "qkit",
              generated_at: "2026-07-26T00:00:00.000Z",
              metrics: [
                { key: "orders_7d", label: "Orders (7d)", value: "42" },
              ],
            },
          }
        : { ok: false, slug: kit.slug },
    );

    render(<TooltipProvider>{await DashboardPage()}</TooltipProvider>);

    expect(fetchVendorMetricsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: "qkit",
        app_url: "https://qkit.merqo.io",
      }),
      "vendor@business.sg",
    );
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("Orders (7d)")).toBeInTheDocument();
  });

  it("shows a pick-a-kit hero (not the overview) for a signed-in user with no kits", async () => {
    requireVendorSessionMock.mockResolvedValue({
      user: { email: "buyer@business.sg" },
      isTeam: false,
      links: [],
    });
    syncVendorKitsMock.mockResolvedValue([]);

    render(<TooltipProvider>{await DashboardPage()}</TooltipProvider>);

    expect(
      screen.getByRole("heading", { name: "Pick a kit to get started" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Activate all my kits" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("kits connected", { exact: false }),
    ).not.toBeInTheDocument();
  });

  it("shows the PrintKit tile with the vendor's print stats", async () => {
    const { container } = await renderWithPrintkit([qkitLink]);

    expect(fetchVendorMetricsMock).toHaveBeenCalledWith(
      printkitRow,
      "vendor@business.sg",
    );
    expect(openPrintKit()).toHaveAttribute(
      "href",
      "https://printkit.merqo.io/dashboard",
    );
    expect(within(cards(container)).getByText("17")).toBeInTheDocument();
    expect(
      screen.getByText(`2 of ${KITS.length} kits connected.`),
    ).toBeInTheDocument();
  });

  it("gives the PrintKit tile no plan badge or plan button, and leaves other tiles as they were", async () => {
    const { container } = await renderWithPrintkit([qkitLink]);

    const grid = within(cards(container));
    expect(grid.getAllByText("Active")).toHaveLength(2);
    expect(grid.getAllByText("Free")).toHaveLength(1);
    expect(grid.getAllByRole("button", { name: /upgrade/i })).toHaveLength(1);
    expect(
      grid.queryByRole("button", { name: /downgrade/i }),
    ).not.toBeInTheDocument();
    expect(grid.getByRole("link", { name: "Open QKit" })).toBeInTheDocument();
  });

  it.each([
    ["the metrics call fails", { ok: false, slug: "printkit" }],
    [
      "printkit reports no metrics",
      { ...printMetrics, data: { ...printMetrics.data, metrics: [] } },
    ],
  ])("hides the PrintKit tile when %s", async (_name, result) => {
    await renderWithPrintkit([qkitLink], result);

    expect(openPrintKit()).not.toBeInTheDocument();
    expect(
      screen.getByText("PrintKit", { selector: "h3, h4" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`1 of ${KITS.length} kits connected.`),
    ).toBeInTheDocument();
  });

  it("still renders, without the PrintKit tile, when the push-only read fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    listPushOnlyProductsMock.mockRejectedValue(new Error("boom"));

    await renderWithPrintkit([qkitLink]);

    expect(openPrintKit()).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open QKit" })).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("leaves PrintKit out of the addable kits only while its tile shows", async () => {
    await renderWithPrintkit([qkitLink]);

    expect(screen.getAllByText("PrintKit")).toHaveLength(1);
  });

  it("shows the overview, not the empty state, to a vendor whose only kit is PrintKit", async () => {
    await renderWithPrintkit([]);

    expect(
      screen.getByRole("heading", { name: "Your kits" }),
    ).toBeInTheDocument();
    expect(openPrintKit()).toBeInTheDocument();
    expect(
      screen.getByText(`1 of ${KITS.length} kits connected.`),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Activate all my kits" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/saved this month/)).not.toBeInTheDocument();
  });
});
