// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@merqo/ui/primitives";
import DashboardPage from "./page";
import {
  kitResult,
  paykitOverview,
  qkitOverview,
} from "../../../../test/lib/overview-fixtures";

const { session, fetchMetrics, refresh } = vi.hoisted(() => ({
  session: vi.fn(),
  fetchMetrics: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/lib/vendor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vendor")>()),
  requireVendorSession: session,
}));
vi.mock("./plan-orders-section", () => ({ PlanOrdersSection: () => null }));
vi.mock("@/lib/vendor-sync", () => ({
  syncVendorKits: vi.fn(async () => (await session()).links),
}));
vi.mock("@/lib/products", () => ({
  listLiveProducts: vi.fn(async () => []),
  listPushOnlyProducts: vi.fn(async () => []),
}));
vi.mock("@/lib/vendor-metrics-client", () => ({
  fetchVendorMetrics: fetchMetrics,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

async function show(
  slugs: string[],
  results: Record<string, ReturnType<typeof kitResult>> = {},
) {
  session.mockResolvedValue({
    user: { id: "u1", email: "v@business.sg" },
    links: slugs.map((product_slug) => ({
      product_slug,
      status: "active",
      plan: "free",
    })),
  });
  fetchMetrics.mockImplementation(
    async ({ slug }: { slug: string }) => results[slug] ?? { ok: false, slug },
  );
  const page = await DashboardPage();
  await act(async () => render(<TooltipProvider>{page}</TooltipProvider>));
}

const h1 = () => screen.getByRole("heading", { level: 1 });
const heading = (name: string) => screen.queryByRole("heading", { name });
const tryAgain = () => screen.queryByRole("button", { name: "Try again" });

describe("vendor overview page", () => {
  beforeEach(() => {
    fetchMetrics.mockReset();
    refresh.mockReset();
  });

  it("shows the sentence, to do and coming up, fetching each kit once", async () => {
    await show(["qkit", "paykit", "stockkit"], {
      qkit: kitResult("qkit", qkitOverview()),
      paykit: kitResult("paykit", paykitOverview()),
    });

    expect(h1()).toHaveTextContent("You made S$420 today from 31 sales");
    expect(heading("To do")).toBeInTheDocument();
    expect(heading("Coming up")).toBeInTheDocument();
    expect(heading("Your kits")).toBeInTheDocument();
    expect(screen.getByText("Paid in full")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /S\$450 still due/ }),
    ).toHaveAttribute(
      "href",
      expect.stringMatching(/\/dashboard\/bookings\/b2$/),
    );
    expect(tryAgain()).not.toBeInTheDocument();
    expect(fetchMetrics.mock.calls.map(([kit]) => kit.slug).sort()).toEqual([
      "paykit",
      "qkit",
      "stockkit",
    ]);
  });

  it("works with only QKit", async () => {
    await show(["qkit"], { qkit: kitResult("qkit", qkitOverview()) });
    expect(h1()).toHaveTextContent("You made S$380 today from 28 sales");
    expect(heading("To do")).not.toBeInTheDocument();
    expect(heading("Coming up")).not.toBeInTheDocument();
  });

  it("works with only PayKit", async () => {
    await show(["paykit"], {
      paykit: kitResult("paykit", paykitOverview()),
    });
    expect(h1()).toHaveTextContent("You made S$40 today from 3 sales");
    expect(heading("To do")).toBeInTheDocument();
  });

  it("names the missing kit and retries", async () => {
    await show(["qkit", "paykit"], {
      qkit: kitResult("qkit", qkitOverview()),
    });
    expect(h1()).toHaveTextContent("S$380 today from QKit");
    expect(
      screen.getByText(
        "PayKit isn't answering, so its payments are missing here.",
      ),
    ).toBeInTheDocument();
    await act(async () => tryAgain()!.click());
    expect(refresh).toHaveBeenCalled();
  });

  it("says one plain line when neither kit answers", async () => {
    await show(["qkit", "paykit"]);
    expect(h1()).toHaveTextContent(
      "QKit and PayKit aren't answering right now.",
    );
    expect(tryAgain()).toBeInTheDocument();
    expect(heading("Set up")).not.toBeInTheDocument();
    expect(screen.queryByText(/S\$0/)).not.toBeInTheDocument();
  });

  it("treats a kit with no overview as not answering, keeping its card", async () => {
    await show(["qkit"], {
      qkit: kitResult("qkit", undefined, [
        { key: "orders_7d", label: "Orders (7d)", value: "148" },
      ]),
    });
    expect(h1()).toHaveTextContent("QKit isn't answering right now.");
    expect(screen.getByText("148")).toBeInTheDocument();
  });

  it("shows the setup steps to a vendor with no sales", async () => {
    await show(["qkit", "paykit"], {
      qkit: kitResult(
        "qkit",
        qkitOverview({
          has_sales: false,
          setup: { has_booth: true, has_menu: true, booth_open: false },
        }),
      ),
      paykit: kitResult(
        "paykit",
        paykitOverview({
          has_sales: false,
          setup: { payments_ready: false },
        }),
      ),
    });
    expect(h1()).toHaveTextContent("Get ready for your first sale");
    expect(screen.getByText("2 of 4 steps done.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Add how you get paid/ }),
    ).toHaveAttribute("href", expect.stringMatching(/\/dashboard\/config$/));
  });

  it("titles the page Overview for a vendor without a sales kit", async () => {
    await show(["stockkit"]);
    expect(h1()).toHaveTextContent("Overview");
    expect(tryAgain()).not.toBeInTheDocument();
    expect(heading("Set up")).not.toBeInTheDocument();
  });
});
