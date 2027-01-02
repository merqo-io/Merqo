// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { PlanOrder } from "@/lib/plan-orders/store";

const m = vi.hoisted(() => ({ listRecentOrders: vi.fn() }));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: vi.fn() }));
vi.mock("@/lib/plan-orders/flag", () => ({ planOrdersEnabled: () => true }));
vi.mock("@/lib/plan-orders/store", () => ({
  listRecentOrders: m.listRecentOrders,
  vendorEmail: async () => "v@test.sg",
}));
vi.mock("./actions", () => ({}));

import { ADMIN_MAIN } from "@merqo/ui";
import PlanOrdersPage from "./page";
import { PAYMENT_REJECTED } from "@/lib/plan-orders/problems";

const order = (over: Partial<PlanOrder>): PlanOrder => ({
  id: "order-1",
  vendorId: "vendor-1",
  planSlug: "tier-a",
  amountCents: 1500,
  interval: "month",
  founder: false,
  status: "paid_claimed",
  paykitTransactionId: "tx-1",
  payUrl: null,
  grantRef: null,
  createdAt: "2026-12-01T00:00:00Z",
  confirmedAt: null,
  grantedAt: null,
  grantedBy: null,
  grantedByAdminId: null,
  problem: null,
  ...over,
});

async function show(over: Partial<PlanOrder>) {
  m.listRecentOrders.mockResolvedValue([order(over)]);
  render(await PlanOrdersPage());
  return screen.queryAllByRole("button").map((b) => b.textContent);
}

beforeEach(() => vi.clearAllMocks());

describe("plan orders admin page", () => {
  it("lists orders in a grid on the shared admin width", async () => {
    await show({});
    expect(screen.getByRole("main")).toHaveClass(...ADMIN_MAIN.split(" "));
    expect(screen.getByRole("list")).toHaveClass(
      "grid",
      "grid-cols-1",
      "xl:grid-cols-2",
    );
    expect(screen.getByText(/v@test\.sg/).parentElement).toHaveClass(
      "min-w-0",
      "break-words",
    );
  });

  it.each([
    ["paid_claimed", null],
    ["confirmed", new Date().toISOString()],
  ] as const)(
    "labels an unfinished close on a %s order and offers only closing",
    async (status, grantedAt) => {
      const buttons = await show({
        status,
        grantedAt,
        problem: "closing as refunded [0a1b2c3d]",
      });
      expect(screen.queryByText(/0a1b2c3d/)).toBeNull();
      expect(
        screen.getByText(/Refunded, but the close did not finish/),
      ).toBeInTheDocument();
      expect(buttons).toEqual(["Close as refunded"]);
      expect(screen.queryByText(/grant did not finish/)).toBeNull();
    },
  );

  it("does not show the marker token on a finished order", async () => {
    await show({
      status: "granted",
      problem: "closing as refunded [0a1b2c3d], was: a note",
    });
    expect(
      screen.getByText("Needs attention: closing as refunded"),
    ).toBeInTheDocument();
  });

  it("offers only closing on an expired paid mismatch", async () => {
    const buttons = await show({
      status: "expired",
      problem: "not granted: PayKit amount 1 differs from order 1500",
    });
    expect(buttons).toEqual(["Close as refunded"]);
  });

  it("offers nothing on an ordinary expired order", async () => {
    expect(await show({ status: "expired" })).toEqual([]);
  });

  it("offers closing for a paid PayKit mismatch", async () => {
    const buttons = await show({
      problem: "not granted: PayKit amount 1 differs from order 1500",
    });
    expect(buttons).toContain("Close as refunded");
  });

  it("does not offer closing for an ordinary paid order", async () => {
    const buttons = await show({ problem: null });
    expect(buttons).toContain("Confirm payment");
    expect(buttons).not.toContain("Close as refunded");
  });

  it("offers reject and the PayKit review link on a claimed order", async () => {
    vi.stubEnv("PAYKIT_URL", "https://paykit.test");
    const buttons = await show({});
    expect(buttons).toContain("Reject");
    expect(buttons).not.toContain("Cancel");
    expect(
      screen.getByRole("link", { name: "Review in PayKit" }),
    ).toHaveAttribute("href", "https://paykit.test/dashboard/confirm/tx-1");
  });

  it("shows a rejected order as closed, not as needing attention", async () => {
    await show({ status: "cancelled", problem: PAYMENT_REJECTED });
    expect(
      screen.getByText("Rejected, payment not found."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Needs attention/)).not.toBeInTheDocument();
  });

  it("keeps showing a problem whose alert did not send", async () => {
    await show({ problem: "not granted: held (alert not sent)" });
    expect(screen.getByText(/held \(alert not sent\)/)).toBeInTheDocument();
  });
});
