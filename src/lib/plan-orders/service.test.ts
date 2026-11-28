import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanOrder } from "./store";

const m = vi.hoisted(() => ({
  loadPlanCatalog: vi.fn(),
  grantSubscription: vi.fn(),
  mintEventPass: vi.fn(),
  syncVendorEntitlements: vi.fn(),
  createCheckout: vi.fn(),
  lookupCheckout: vi.fn(),
  claimGrant: vi.fn(),
  findPendingOrder: vi.fn(),
  getOrder: vi.fn(),
  insertOrder: vi.fn(),
  listOpenOrders: vi.fn(),
  markGranted: vi.fn(),
  releaseGrant: vi.fn(),
  setCheckout: vi.fn(),
  transition: vi.fn(),
  vendorEmail: vi.fn(),
}));
vi.mock("@/lib/pricing/catalog", () => ({
  loadPlanCatalog: m.loadPlanCatalog,
}));
vi.mock("@/lib/entitlements/store", () => ({
  grantSubscription: m.grantSubscription,
  mintEventPass: m.mintEventPass,
}));
vi.mock("@/lib/entitlements/push", () => ({
  syncVendorEntitlements: m.syncVendorEntitlements,
}));
vi.mock("@/lib/paykit/client", () => ({
  createCheckout: m.createCheckout,
  lookupCheckout: m.lookupCheckout,
}));
vi.mock("./store", () => ({
  claimGrant: m.claimGrant,
  findPendingOrder: m.findPendingOrder,
  getOrder: m.getOrder,
  insertOrder: m.insertOrder,
  listOpenOrders: m.listOpenOrders,
  markGranted: m.markGranted,
  releaseGrant: m.releaseGrant,
  setCheckout: m.setCheckout,
  transition: m.transition,
  vendorEmail: m.vendorEmail,
}));

import {
  cancelOrder,
  orderAmountCents,
  reconcileOpenOrders,
  reconcileOrder,
  startPlanOrder,
} from "./service";

const plan = (over: object = {}) => ({
  slug: "tier-a",
  kind: "kit",
  monthlyCents: 1500,
  includedKits: ["qkit"],
  active: true,
  eventPass: null,
  ...over,
});

const order = (over: Partial<PlanOrder> = {}): PlanOrder => ({
  id: "order-1",
  vendorId: "vendor-1",
  planSlug: "tier-a",
  amountCents: 1500,
  status: "pending",
  paykitTransactionId: null,
  payUrl: null,
  grantRef: null,
  createdAt: "2026-11-28T00:00:00Z",
  confirmedAt: null,
  grantedAt: null,
  ...over,
});

const NOW = new Date("2026-11-29T00:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  m.loadPlanCatalog.mockResolvedValue([plan()]);
  m.getOrder.mockResolvedValue(order());
  m.claimGrant.mockResolvedValue(true);
  m.markGranted.mockResolvedValue(undefined);
  m.releaseGrant.mockResolvedValue(undefined);
  m.transition.mockResolvedValue(true);
  m.grantSubscription.mockResolvedValue("sub-1");
  m.vendorEmail.mockResolvedValue("v@test.sg");
  m.createCheckout.mockResolvedValue({
    transaction_id: "tx-1",
    status: "pending",
    pay_url: "https://paykit.test/pay/tx-1?k=t",
  });
});

describe("orderAmountCents", () => {
  it("reads the catalog price, never a constant", () => {
    expect(orderAmountCents(plan({ monthlyCents: 4321 }) as never)).toBe(4321);
    expect(
      orderAmountCents(
        plan({
          kind: "event_pass",
          monthlyCents: 0,
          eventPass: {
            minCents: 900,
            perCupCents: 1,
            capCents: 2000,
            durationDays: 3,
          },
        }) as never,
      ),
    ).toBe(900);
  });

  it("refuses free, inactive and unpriced plans", () => {
    expect(
      orderAmountCents(plan({ kind: "free", monthlyCents: 0 }) as never),
    ).toBeNull();
    expect(orderAmountCents(plan({ active: false }) as never)).toBeNull();
  });
});

describe("startPlanOrder", () => {
  const input = {
    vendorId: "vendor-1",
    planSlug: "tier-a",
    returnUrl: "https://merqo.test/api/plan-orders/return",
  };

  it("creates an order at the catalog price and returns the pay url", async () => {
    m.findPendingOrder.mockResolvedValue(null);
    m.insertOrder.mockResolvedValue(order());
    const res = await startPlanOrder(input);
    expect(res).toEqual({ ok: true, url: "https://paykit.test/pay/tx-1?k=t" });
    expect(m.insertOrder).toHaveBeenCalledWith({
      vendorId: "vendor-1",
      planSlug: "tier-a",
      amountCents: 1500,
    });
    expect(m.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ orderRef: "order-1", amountCents: 1500 }),
    );
    expect(m.setCheckout).toHaveBeenCalledWith(
      "order-1",
      "tx-1",
      "https://paykit.test/pay/tx-1?k=t",
    );
  });

  it("reuses the pending order and replays the same checkout", async () => {
    m.findPendingOrder.mockResolvedValue(order({ amountCents: 1000 }));
    await startPlanOrder(input);
    expect(m.insertOrder).not.toHaveBeenCalled();
    expect(m.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ orderRef: "order-1", amountCents: 1000 }),
    );
  });

  it("falls back to the winner of an insert race", async () => {
    m.findPendingOrder
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(order());
    m.insertOrder.mockResolvedValue(null);
    expect((await startPlanOrder(input)).ok).toBe(true);
  });

  it("rejects a plan that cannot be ordered", async () => {
    m.loadPlanCatalog.mockResolvedValue([plan({ active: false })]);
    const res = await startPlanOrder(input);
    expect(res.ok).toBe(false);
    expect(m.insertOrder).not.toHaveBeenCalled();
    expect(m.createCheckout).not.toHaveBeenCalled();
  });
});

describe("reconcileOrder", () => {
  it("grants a subscription once paykit confirms", async () => {
    m.lookupCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "confirmed",
      confirmed_at: "2026-11-29T00:10:00Z",
    });
    expect(await reconcileOrder("order-1", NOW)).toBe("granted");
    expect(m.claimGrant).toHaveBeenCalledWith(
      "order-1",
      "2026-11-29T00:10:00Z",
    );
    expect(m.grantSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        vendorId: "vendor-1",
        priceCents: 1500,
        interval: "month",
        founder: false,
      }),
    );
    expect(m.markGranted).toHaveBeenCalledWith("order-1", "sub-1");
    expect(m.syncVendorEntitlements).toHaveBeenCalledWith({
      id: "vendor-1",
      email: "v@test.sg",
    });
  });

  it("mints an event pass for an event pass plan", async () => {
    m.loadPlanCatalog.mockResolvedValue([
      plan({
        kind: "event_pass",
        eventPass: {
          minCents: 900,
          perCupCents: 1,
          capCents: 2000,
          durationDays: 3,
        },
      }),
    ]);
    m.mintEventPass.mockResolvedValue("pass-1");
    m.lookupCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "confirmed",
      confirmed_at: null,
    });
    expect(await reconcileOrder("order-1", NOW)).toBe("granted");
    expect(m.mintEventPass).toHaveBeenCalledWith(
      expect.objectContaining({ vendorId: "vendor-1", prepaidCents: 1500 }),
    );
    expect(m.markGranted).toHaveBeenCalledWith("order-1", "pass-1");
  });

  it("grants nothing when another run already holds the claim", async () => {
    m.lookupCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "confirmed",
      confirmed_at: null,
    });
    m.claimGrant.mockResolvedValue(false);
    expect(await reconcileOrder("order-1", NOW)).toBe("unchanged");
    expect(m.grantSubscription).not.toHaveBeenCalled();
    expect(m.markGranted).not.toHaveBeenCalled();
  });

  it("two concurrent runs grant exactly once", async () => {
    m.lookupCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "confirmed",
      confirmed_at: null,
    });
    m.claimGrant.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const out = await Promise.all([
      reconcileOrder("order-1", NOW),
      reconcileOrder("order-1", NOW),
    ]);
    expect(out.sort()).toEqual(["granted", "unchanged"]);
    expect(m.grantSubscription).toHaveBeenCalledTimes(1);
  });

  it("releases the claim when the grant fails so a later run retries", async () => {
    m.lookupCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "confirmed",
      confirmed_at: null,
    });
    m.grantSubscription.mockRejectedValue(new Error("db"));
    await expect(reconcileOrder("order-1", NOW)).rejects.toThrow("db");
    expect(m.releaseGrant).toHaveBeenCalledWith("order-1");
    expect(m.markGranted).not.toHaveBeenCalled();
  });

  it("keeps the claim when the grant succeeded but the mark failed", async () => {
    m.lookupCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "confirmed",
      confirmed_at: null,
    });
    m.markGranted.mockRejectedValue(new Error("db"));
    await expect(reconcileOrder("order-1", NOW)).rejects.toThrow("db");
    expect(m.releaseGrant).not.toHaveBeenCalled();
  });

  it("does nothing for orders already closed", async () => {
    for (const status of ["granted", "cancelled", "expired"] as const) {
      m.getOrder.mockResolvedValue(order({ status }));
      expect(await reconcileOrder("order-1", NOW)).toBe("unchanged");
    }
    expect(m.lookupCheckout).not.toHaveBeenCalled();
  });

  it("marks a claimed payment as paid_claimed", async () => {
    m.lookupCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "claimed",
      confirmed_at: null,
    });
    expect(await reconcileOrder("order-1", NOW)).toBe("claimed");
    expect(m.transition).toHaveBeenCalledWith("order-1", ["pending"], {
      status: "paid_claimed",
    });
  });

  it("expires an unpaid order after 7 days", async () => {
    m.getOrder.mockResolvedValue(order({ createdAt: "2026-11-20T00:00:00Z" }));
    m.lookupCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "pending",
      confirmed_at: null,
    });
    expect(await reconcileOrder("order-1", NOW)).toBe("expired");
    expect(m.transition).toHaveBeenCalledWith(
      "order-1",
      ["pending", "paid_claimed"],
      { status: "expired" },
    );
  });

  it("still grants an old order whose payment was confirmed", async () => {
    m.getOrder.mockResolvedValue(order({ createdAt: "2026-11-01T00:00:00Z" }));
    m.lookupCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "confirmed",
      confirmed_at: null,
    });
    expect(await reconcileOrder("order-1", NOW)).toBe("granted");
  });

  it("waits while a young order is unpaid", async () => {
    m.lookupCheckout.mockResolvedValue(null);
    expect(await reconcileOrder("order-1", NOW)).toBe("waiting");
    expect(m.transition).not.toHaveBeenCalled();
  });
});

describe("cancelOrder", () => {
  it("only cancels unpaid orders", async () => {
    await cancelOrder("order-1");
    expect(m.transition).toHaveBeenCalledWith(
      "order-1",
      ["pending", "paid_claimed"],
      { status: "cancelled" },
    );
  });
});

describe("reconcileOpenOrders", () => {
  it("counts results and survives a failing order", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.listOpenOrders.mockResolvedValue([
      order({ id: "a" }),
      order({ id: "b" }),
    ]);
    m.getOrder.mockImplementation(async (id: string) => order({ id }));
    m.lookupCheckout
      .mockRejectedValueOnce(new Error("paykit down"))
      .mockResolvedValueOnce({
        transaction_id: "tx-1",
        status: "confirmed",
        confirmed_at: null,
      });
    expect(await reconcileOpenOrders("vendor-1")).toEqual({
      checked: 2,
      granted: 1,
      expired: 0,
      failed: 1,
    });
    expect(m.listOpenOrders).toHaveBeenCalledWith("vendor-1");
  });
});
