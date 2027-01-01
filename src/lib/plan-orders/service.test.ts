import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanOrder } from "./store";

const m = vi.hoisted(() => ({
  loadPlanCatalog: vi.fn(),
  loadVendorSubscriptions: vi.fn(),
  eventPassExists: vi.fn(),
  reserveGrantRef: vi.fn(),
  reclaimStaleGrant: vi.fn(),
  setProblem: vi.fn(),
  grantSubscription: vi.fn(),
  mintEventPass: vi.fn(),
  syncVendorEntitlements: vi.fn(),
  confirmCheckout: vi.fn(),
  createCheckout: vi.fn(),
  lookupCheckout: vi.fn(),
  unclaimCheckout: vi.fn(),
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
  loadFounderOffer: vi.fn(),
  periodStartSupported: vi.fn(),
  readPeriodStart: vi.fn(),
  reservePeriodStart: vi.fn(),
  unfinishedGrant: vi.fn(),
  replacePeriodStart: vi.fn(),
  returnToPending: vi.fn(),
  emailVendor: vi.fn(),
  listCancelledCheckouts: vi.fn(),
  flagCancelledOrder: vi.fn(),
  notifyFounder: vi.fn(),
  listVendorCancelledCheckouts: vi.fn(),
  raiseStuckProblem: vi.fn(),
  clearStuckProblem: vi.fn(),
  clearGrantedMarker: vi.fn(),
  closeAsRefundedOrder: vi.fn(),
  countOrdersSince: vi.fn(),
  markAlertUnsent: vi.fn(),
  markClosing: vi.fn(),
  removeClosingMarker: vi.fn(),
}));
vi.mock("@/lib/pricing/catalog", () => ({
  loadPlanCatalog: m.loadPlanCatalog,
}));
vi.mock("@/lib/entitlements/founder-offer", () => ({
  loadFounderOffer: m.loadFounderOffer,
}));
vi.mock("@/lib/entitlements/store", () => ({
  FounderCapError: class FounderCapError extends Error {},
  FounderClosedError: class FounderClosedError extends Error {},
  grantSubscription: m.grantSubscription,
  loadVendorSubscriptions: m.loadVendorSubscriptions,
  mintEventPass: m.mintEventPass,
}));
vi.mock("@/lib/founder-alert", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/founder-alert")>()),
  notifyFounder: m.notifyFounder,
}));
vi.mock("@/lib/entitlements/push", () => ({
  syncVendorEntitlements: m.syncVendorEntitlements,
}));
vi.mock("@/lib/paykit/client", () => ({
  confirmCheckout: m.confirmCheckout,
  createCheckout: m.createCheckout,
  lookupCheckout: m.lookupCheckout,
  unclaimCheckout: m.unclaimCheckout,
}));
vi.mock("./stuck-store", () => ({
  raiseStuckProblem: m.raiseStuckProblem,
  flagCancelledOrder: m.flagCancelledOrder,
  clearStuckProblem: m.clearStuckProblem,
  clearGrantedMarker: m.clearGrantedMarker,
  closeAsRefundedOrder: m.closeAsRefundedOrder,
  markAlertUnsent: m.markAlertUnsent,
  markClosing: m.markClosing,
  removeClosingMarker: m.removeClosingMarker,
}));
vi.mock("./vendor-email", () => ({ emailVendor: m.emailVendor }));
vi.mock("./pending-store", () => ({
  returnToPending: m.returnToPending,
}));
vi.mock("./store", () => ({
  claimGrant: m.claimGrant,
  eventPassExists: m.eventPassExists,
  reserveGrantRef: m.reserveGrantRef,
  reclaimStaleGrant: m.reclaimStaleGrant,
  setProblem: m.setProblem,
  findPendingOrder: m.findPendingOrder,
  getOrder: m.getOrder,
  insertOrder: m.insertOrder,
  listOpenOrders: m.listOpenOrders,
  markGranted: m.markGranted,
  releaseGrant: m.releaseGrant,
  setCheckout: m.setCheckout,
  transition: m.transition,
  vendorEmail: m.vendorEmail,
  periodStartSupported: m.periodStartSupported,
  readPeriodStart: m.readPeriodStart,
  reservePeriodStart: m.reservePeriodStart,
  unfinishedGrant: m.unfinishedGrant,
  replacePeriodStart: m.replacePeriodStart,
  listCancelledCheckouts: m.listCancelledCheckouts,
  listVendorCancelledCheckouts: m.listVendorCancelledCheckouts,
  countOrdersSince: m.countOrdersSince,
}));

import {
  cancelOrder,
  confirmAndGrantOrder,
  isStuckGrant,
  orderAmountCents,
  reconcileFromCallback,
  reconcileOpenOrders,
  reconcileOrder,
  rejectOrder,
  startPlanOrder,
} from "./service";
import { closeAsRefunded } from "./close";
import {
  CLOSED_AS_REFUNDED,
  NOT_GRANTED,
  PAID_AFTER_CANCEL,
  PAYMENT_REJECTED,
} from "./problems";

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
  interval: "month",
  founder: false,
  status: "pending",
  paykitTransactionId: null,
  payUrl: null,
  grantRef: null,
  createdAt: "2026-11-28T00:00:00Z",
  confirmedAt: null,
  grantedAt: null,
  grantedBy: null,
  grantedByAdminId: null,
  problem: null,
  ...over,
});

const passPlan = (over: object = {}) =>
  plan({
    kind: "event_pass",
    eventPass: { priceCents: 1400, durationDays: 3 },
    ...over,
  });
const useEventPassPlan = () =>
  m.loadPlanCatalog.mockResolvedValue([passPlan()]);
const NOW = new Date("2026-11-29T00:00:00Z");
const CLAIM = "2026-11-29T00:00:00.000Z";
const CRON = { by: "cron" } as const;
const run = (over: object = {}) => ({ actor: CRON, now: NOW, ...over });

const remote = (
  status: string,
  confirmedAt: string | null = null,
  over: object = {},
) => ({
  transaction_id: "tx-1",
  status,
  amount_cents: 1500,
  order_ref: "order-1",
  confirmed_at: confirmedAt,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  m.loadPlanCatalog.mockResolvedValue([plan()]);
  m.getOrder.mockResolvedValue(order());
  m.claimGrant.mockResolvedValue(CLAIM);
  m.reclaimStaleGrant.mockResolvedValue(null);
  m.reserveGrantRef.mockResolvedValue("pass-ref");
  m.eventPassExists.mockResolvedValue(false);
  m.setProblem.mockResolvedValue(undefined);
  m.listOpenOrders.mockResolvedValue([]);
  m.lookupCheckout.mockResolvedValue(null);
  m.loadFounderOffer.mockResolvedValue({ open: false, spotsLeft: 0 });
  m.loadVendorSubscriptions.mockResolvedValue([]);
  m.markGranted.mockResolvedValue(true);
  m.releaseGrant.mockResolvedValue(undefined);
  m.periodStartSupported.mockResolvedValue(true);
  m.readPeriodStart.mockResolvedValue(null);
  m.reservePeriodStart.mockImplementation(
    async (_id: string, candidate: string) => candidate,
  );
  m.unfinishedGrant.mockResolvedValue(null);
  m.replacePeriodStart.mockResolvedValue(undefined);
  m.listCancelledCheckouts.mockResolvedValue([]);
  m.listVendorCancelledCheckouts.mockResolvedValue([]);
  m.raiseStuckProblem.mockResolvedValue(true);
  m.clearStuckProblem.mockResolvedValue(undefined);
  m.clearGrantedMarker.mockResolvedValue(undefined);
  m.closeAsRefundedOrder.mockResolvedValue(true);
  m.countOrdersSince.mockResolvedValue(0);
  m.notifyFounder.mockResolvedValue(true);
  m.markAlertUnsent.mockResolvedValue(undefined);
  m.markClosing.mockResolvedValue(true);
  m.removeClosingMarker.mockResolvedValue(undefined);
  m.flagCancelledOrder.mockResolvedValue(true);
  m.transition.mockResolvedValue(true);
  m.returnToPending.mockResolvedValue("moved");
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
    expect(orderAmountCents(passPlan({ monthlyCents: 0 }) as never)).toBe(1400);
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
      interval: "month",
      founder: false,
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

  it("fails when paykit returns no pay url", async () => {
    m.findPendingOrder.mockResolvedValue(null);
    m.insertOrder.mockResolvedValue(order());
    m.createCheckout.mockResolvedValue({
      transaction_id: "tx-1",
      status: "pending",
    });
    const res = await startPlanOrder(input);
    expect(res.ok).toBe(false);
    expect(m.setCheckout).not.toHaveBeenCalled();
  });

  it("reuses the pending order and replays the same checkout", async () => {
    m.findPendingOrder.mockResolvedValue(order());
    await startPlanOrder(input);
    expect(m.insertOrder).not.toHaveBeenCalled();
    expect(m.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ orderRef: "order-1", amountCents: 1500 }),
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
    m.lookupCheckout.mockResolvedValue(
      remote("confirmed", "2026-11-29T00:10:00Z"),
    );
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.claimGrant).toHaveBeenCalledWith(
      "order-1",
      "2026-11-29T00:10:00Z",
      CRON,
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
    useEventPassPlan();
    m.mintEventPass.mockResolvedValue("pass-1");
    m.lookupCheckout.mockResolvedValue(remote("confirmed", null));
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.mintEventPass).toHaveBeenCalledWith(
      expect.objectContaining({ vendorId: "vendor-1", prepaidCents: 1500 }),
    );
    expect(m.markGranted).toHaveBeenCalledWith("order-1", "pass-1");
  });

  it("two concurrent runs grant exactly once", async () => {
    m.lookupCheckout.mockResolvedValue(remote("confirmed", null));
    m.claimGrant.mockResolvedValueOnce(CLAIM).mockResolvedValueOnce(null);
    const out = await Promise.all([
      reconcileOrder("order-1", run()),
      reconcileOrder("order-1", run()),
    ]);
    expect(out.sort()).toEqual(["granted", "unchanged"]);
    expect(m.grantSubscription).toHaveBeenCalledTimes(1);
    expect(m.markGranted).toHaveBeenCalledTimes(1);
    expect(m.emailVendor).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "order-1" }),
      "started",
    );
  });

  it("releases the claim when the grant fails so a later run retries", async () => {
    m.lookupCheckout.mockResolvedValue(remote("confirmed", null));
    m.grantSubscription.mockRejectedValue(new Error("db"));
    await expect(reconcileOrder("order-1", run())).rejects.toThrow("db");
    expect(m.releaseGrant).toHaveBeenCalledWith("order-1", CLAIM);
    expect(m.markGranted).not.toHaveBeenCalled();
  });

  it("keeps the claim when the grant succeeded but the mark failed", async () => {
    m.lookupCheckout.mockResolvedValue(remote("confirmed", null));
    m.markGranted.mockRejectedValue(new Error("db"));
    await expect(reconcileOrder("order-1", run())).rejects.toThrow("db");
    expect(m.releaseGrant).not.toHaveBeenCalled();
  });

  it("does nothing for orders already closed", async () => {
    for (const status of ["granted", "cancelled"] as const) {
      m.getOrder.mockResolvedValue(order({ status }));
      expect(await reconcileOrder("order-1", run())).toBe("unchanged");
    }
    expect(m.lookupCheckout).not.toHaveBeenCalled();
  });

  it("expires an unpaid order after 7 days", async () => {
    m.getOrder.mockResolvedValue(order({ createdAt: "2026-11-20T00:00:00Z" }));
    m.lookupCheckout.mockResolvedValue(remote("pending", null));
    expect(await reconcileOrder("order-1", run())).toBe("expired");
    expect(m.transition).toHaveBeenCalledWith(
      "order-1",
      ["pending", "paid_claimed"],
      { status: "expired" },
    );
  });

  it("still grants an old order whose payment was confirmed", async () => {
    m.getOrder.mockResolvedValue(order({ createdAt: "2026-11-01T00:00:00Z" }));
    m.lookupCheckout.mockResolvedValue(remote("confirmed", null));
    expect(await reconcileOrder("order-1", run())).toBe("granted");
  });

  it("waits while a young order is unpaid", async () => {
    m.lookupCheckout.mockResolvedValue(null);
    expect(await reconcileOrder("order-1", run())).toBe("waiting");
    expect(m.transition).not.toHaveBeenCalled();
  });
});

describe("stuck claims", () => {
  const stuck = order({
    status: "confirmed",
    confirmedAt: "2026-11-29T00:00:00Z",
    grantedAt: "2026-11-28T23:00:00Z",
    grantedBy: "cron",
  });

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.getOrder.mockResolvedValue(stuck);
    m.lookupCheckout.mockResolvedValue(
      remote("confirmed", "2026-11-29T00:00:00Z"),
    );
    m.claimGrant.mockResolvedValue(null);
  });

  it("takes over a claim older than ten minutes and grants", async () => {
    m.reclaimStaleGrant.mockResolvedValue(CLAIM);
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.reclaimStaleGrant).toHaveBeenCalledWith(
      "order-1",
      new Date(NOW.getTime() - 10 * 60_000).toISOString(),
      CRON,
    );
    expect(m.markGranted).toHaveBeenCalledWith("order-1", "sub-1");
  });

  it("leaves a fresh claim alone", async () => {
    expect(await reconcileOrder("order-1", run())).toBe("unchanged");
    expect(m.grantSubscription).not.toHaveBeenCalled();
  });

  it("reuses the reserved event pass when its row already exists", async () => {
    useEventPassPlan();
    m.reclaimStaleGrant.mockResolvedValue(CLAIM);
    m.reserveGrantRef.mockResolvedValue("pass-0");
    m.eventPassExists.mockResolvedValue(true);
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.mintEventPass).not.toHaveBeenCalled();
    expect(m.markGranted).toHaveBeenCalledWith("order-1", "pass-0");
  });

  it("mints the reserved id when the pass row is missing", async () => {
    useEventPassPlan();
    m.reclaimStaleGrant.mockResolvedValue(CLAIM);
    m.reserveGrantRef.mockResolvedValue("pass-0");
    m.eventPassExists.mockResolvedValue(false);
    m.mintEventPass.mockResolvedValue("pass-0");
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.mintEventPass).toHaveBeenCalledWith(
      expect.objectContaining({ id: "pass-0", vendorId: "vendor-1" }),
    );
    expect(m.markGranted).toHaveBeenCalledWith("order-1", "pass-0");
  });

  it("reserves the pass id before minting", async () => {
    useEventPassPlan();
    m.reclaimStaleGrant.mockResolvedValue(CLAIM);
    m.mintEventPass.mockResolvedValue("pass-ref");
    await reconcileOrder("order-1", run());
    expect(m.reserveGrantRef).toHaveBeenCalledWith(
      "order-1",
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(m.reserveGrantRef.mock.invocationCallOrder[0]).toBeLessThan(
      m.mintEventPass.mock.invocationCallOrder[0],
    );
  });

  it("logs a failed release and still throws the grant error", async () => {
    m.claimGrant.mockResolvedValue(true);
    m.grantSubscription.mockRejectedValue(new Error("db"));
    m.releaseGrant.mockRejectedValue(new Error("release"));
    await expect(reconcileOrder("order-1", run())).rejects.toThrow("db");
    expect(console.error).toHaveBeenCalledWith(
      "plan order release failed",
      "order-1",
      expect.any(Error),
    );
  });

  it("logs a grant that was not recorded", async () => {
    m.claimGrant.mockResolvedValue(true);
    m.markGranted.mockRejectedValue(new Error("db"));
    await expect(reconcileOrder("order-1", run())).rejects.toThrow("db");
    expect(console.error).toHaveBeenCalledWith(
      "plan order granted, not recorded",
      "order-1",
      "sub-1",
      expect.any(Error),
    );
  });
});

describe("paykit disagreement", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("refuses to grant when the amount differs and records why", async () => {
    m.lookupCheckout.mockResolvedValue(
      remote("confirmed", null, { amount_cents: 100 }),
    );
    expect(await reconcileOrder("order-1", run())).toBe("mismatch");
    expect(m.claimGrant).not.toHaveBeenCalled();
    expect(m.raiseStuckProblem).toHaveBeenCalledWith(
      "order-1",
      expect.stringContaining("100"),
    );
    expect(console.error).toHaveBeenCalled();
  });

  it("refuses to grant when the order reference differs", async () => {
    m.lookupCheckout.mockResolvedValue(
      remote("confirmed", null, { order_ref: "other" }),
    );
    expect(await reconcileOrder("order-1", run())).toBe("mismatch");
    expect(m.grantSubscription).not.toHaveBeenCalled();
  });

  it("clears an old problem once paykit agrees again", async () => {
    m.getOrder.mockResolvedValue(order({ problem: "old" }));
    m.lookupCheckout.mockResolvedValue(remote("pending"));
    await reconcileOrder("order-1", run());
    expect(m.setProblem).toHaveBeenCalledWith("order-1", null);
  });
});

describe("expired orders", () => {
  it("still grants when paykit shows the late payment confirmed", async () => {
    m.getOrder.mockResolvedValue(order({ status: "expired" }));
    m.lookupCheckout.mockResolvedValue(remote("confirmed"));
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.lookupCheckout).toHaveBeenCalled();
  });

  it("stays expired when paykit shows nothing paid", async () => {
    m.getOrder.mockResolvedValue(order({ status: "expired" }));
    m.lookupCheckout.mockResolvedValue(remote("pending"));
    expect(await reconcileOrder("order-1", run())).toBe("unchanged");
    expect(m.transition).not.toHaveBeenCalled();
  });
});

const held = (over: object = {}) => ({
  planSlug: "tier-b",
  status: "active",
  includedKits: ["qkit"],
  source: "admin_manual",
  currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  ...over,
});

describe("one active plan per kit", () => {
  const input = {
    vendorId: "vendor-1",
    planSlug: "tier-a",
    returnUrl: "https://merqo.test/api/plan-orders/return",
  };

  it("blocks a subscription plan for a kit the vendor already has", async () => {
    m.loadVendorSubscriptions.mockResolvedValue([held()]);
    const res = await startPlanOrder(input);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.error).toMatch(
      /already have an active plan/,
    );
    expect(m.insertOrder).not.toHaveBeenCalled();
    expect(m.createCheckout).not.toHaveBeenCalled();
  });

  it("allows a different kit and ignores ended subscriptions", async () => {
    m.findPendingOrder.mockResolvedValue(order());
    m.loadVendorSubscriptions.mockResolvedValue([
      held({ includedKits: ["loopkit"] }),
      held({ status: "canceled" }),
    ]);
    expect((await startPlanOrder(input)).ok).toBe(true);
  });

  it("never blocks an event pass", async () => {
    useEventPassPlan();
    m.loadVendorSubscriptions.mockResolvedValue([held()]);
    m.findPendingOrder.mockResolvedValue(order({ amountCents: 1400 }));
    expect((await startPlanOrder(input)).ok).toBe(true);
    expect(m.loadVendorSubscriptions).not.toHaveBeenCalled();
  });
});

describe("grant-time checks", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.lookupCheckout.mockResolvedValue(remote("confirmed"));
  });

  it("refuses to grant when the vendor now holds a plan for the kit", async () => {
    m.loadVendorSubscriptions.mockResolvedValue([held()]);
    expect(await reconcileOrder("order-1", run())).toBe("mismatch");
    expect(m.grantSubscription).not.toHaveBeenCalled();
    expect(m.markGranted).not.toHaveBeenCalled();
    expect(m.raiseStuckProblem).toHaveBeenCalledWith(
      "order-1",
      expect.stringContaining("active plan"),
    );
    expect(m.releaseGrant).toHaveBeenCalledWith("order-1", CLAIM);
  });

  it("does not count the order's own plan row as an overlap", async () => {
    m.loadVendorSubscriptions.mockResolvedValue([held({ planSlug: "tier-a" })]);
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.grantSubscription).toHaveBeenCalled();
  });
});

describe("isStuckGrant", () => {
  const claimed = (grantedAt: string | null, status = "confirmed") =>
    order({ status: status as PlanOrder["status"], grantedAt });

  it("is true once a confirmed claim is ten minutes old", () => {
    expect(isStuckGrant(claimed("2026-11-28T23:50:00Z"), NOW)).toBe(true);
  });

  it("is false for a fresh claim, no claim or a granted order", () => {
    expect(isStuckGrant(claimed("2026-11-28T23:55:00Z"), NOW)).toBe(false);
    expect(isStuckGrant(claimed(null), NOW)).toBe(false);
    expect(isStuckGrant(claimed("2026-11-28T00:00:00Z", "granted"), NOW)).toBe(
      false,
    );
  });
});

describe("confirmAndGrantOrder", () => {
  const claimed = (over: Partial<PlanOrder> = {}) =>
    order({ status: "paid_claimed", paykitTransactionId: "tx-1", ...over });

  it.each([
    ["pending", { status: "pending" as const }],
    ["expired", { status: "expired" as const }],
    ["cancelled", { status: "cancelled" as const }],
    ["without a transaction", { paykitTransactionId: null }],
  ])("refuses an order that is %s", async (_n, over) => {
    m.getOrder.mockResolvedValue(claimed(over));
    expect(await confirmAndGrantOrder("order-1", run())).toBe(
      "not_confirmable",
    );
    expect(m.confirmCheckout).not.toHaveBeenCalled();
  });

  it("refuses an unknown order", async () => {
    m.getOrder.mockResolvedValue(null);
    expect(await confirmAndGrantOrder("order-1", run())).toBe(
      "not_confirmable",
    );
  });

  it("says already confirmed when the grant is stuck", async () => {
    m.getOrder.mockResolvedValue(claimed({ status: "confirmed" }));
    expect(await confirmAndGrantOrder("order-1", run())).toBe(
      "already_confirmed",
    );
    expect(m.confirmCheckout).not.toHaveBeenCalled();
  });

  it("refuses when paykit has no such transaction", async () => {
    m.getOrder.mockResolvedValue(claimed());
    m.lookupCheckout.mockResolvedValue(remote("claimed"));
    m.confirmCheckout.mockResolvedValue(null);
    expect(await confirmAndGrantOrder("order-1", run())).toBe(
      "paykit_not_found",
    );
    expect(m.grantSubscription).not.toHaveBeenCalled();
  });

  it("does not confirm when paykit's amount differs", async () => {
    m.getOrder.mockResolvedValue(claimed());
    m.lookupCheckout.mockResolvedValue(
      remote("claimed", null, { amount_cents: 99 }),
    );
    expect(await confirmAndGrantOrder("order-1", run())).toBe("mismatch");
    expect(m.raiseStuckProblem).toHaveBeenCalledWith(
      "order-1",
      expect.stringContaining("amount"),
    );
    expect(m.confirmCheckout).not.toHaveBeenCalled();
  });

  it("confirms in paykit, signals it, then grants", async () => {
    m.getOrder.mockResolvedValue(claimed());
    m.confirmCheckout.mockResolvedValue(
      remote("confirmed", "2026-11-29T00:10:00Z"),
    );
    m.lookupCheckout.mockResolvedValue(
      remote("confirmed", "2026-11-29T00:10:00Z"),
    );
    const onConfirmed = vi.fn().mockResolvedValue(undefined);
    expect(await confirmAndGrantOrder("order-1", run({ onConfirmed }))).toBe(
      "granted",
    );
    expect(m.confirmCheckout).toHaveBeenCalledWith("tx-1");
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(m.grantSubscription).toHaveBeenCalled();
  });

  it("signals the confirmation before a failing reconcile throws", async () => {
    m.getOrder.mockResolvedValue(claimed());
    m.confirmCheckout.mockResolvedValue(remote("confirmed"));
    m.lookupCheckout
      .mockResolvedValueOnce(remote("claimed"))
      .mockRejectedValueOnce(new Error("paykit down"));
    const onConfirmed = vi.fn().mockResolvedValue(undefined);
    await expect(
      confirmAndGrantOrder("order-1", run({ onConfirmed })),
    ).rejects.toThrow("paykit down");
    expect(onConfirmed).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["rejected", { status: "cancelled" as const }, "cancelled", true],
    ["granted", { status: "granted" as const }, "unchanged", false],
    [
      "closed as refunded",
      { status: "cancelled" as const, problem: CLOSED_AS_REFUNDED },
      "unchanged",
      false,
    ],
  ])("handles an order %s meanwhile", async (_n, now, outcome, flagged) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.getOrder.mockResolvedValueOnce(claimed()).mockResolvedValue(claimed(now));
    m.confirmCheckout.mockResolvedValue(remote("confirmed"));
    m.flagCancelledOrder.mockRejectedValue(new Error("down"));
    expect(await confirmAndGrantOrder("order-1", run())).toBe(outcome);
    expect(m.flagCancelledOrder.mock.calls).toEqual(
      flagged ? [["order-1", PAID_AFTER_CANCEL]] : [],
    );
    expect(m.grantSubscription).not.toHaveBeenCalled();
  });
});

describe("cancelOrder", () => {
  it.each([
    ["unpaid", "pending", true],
    ["never seen", null, true],
    ["confirmed", "confirmed", false],
    ["claimed", "claimed", false],
  ])("handles an order paykit shows %s", async (_n, status, cancelled) => {
    m.lookupCheckout.mockResolvedValue(status && remote(status));
    expect(await cancelOrder("order-1")).toBe(cancelled);
    expect(m.transition.mock.calls).toEqual(
      cancelled
        ? [["order-1", ["pending", "paid_claimed"], { status: "cancelled" }]]
        : [],
    );
  });
});

describe("rejectOrder", () => {
  const claimed = () =>
    order({ status: "paid_claimed", paykitTransactionId: "tx-1" });

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.getOrder.mockResolvedValue(claimed());
    m.transition.mockResolvedValue(true);
  });

  const cancelled = "paid_after_cancel";

  it.each([
    ["a claim", "claimed", "pending", "rejected"],
    ["a claim already withdrawn", "pending", "pending", "rejected"],
    ["a confirmed lookup", "confirmed", "pending", "confirmed"],
    ["a confirmation at unclaim", "claimed", "confirmed", "confirmed"],
    ["a confirm after the cancel", "claimed", "pending", cancelled],
  ])("handles %s", async (_name, seen, after, outcome) => {
    const later = outcome === cancelled ? "confirmed" : "pending";
    m.lookupCheckout
      .mockResolvedValueOnce(remote(seen))
      .mockResolvedValue(remote(later));
    m.unclaimCheckout.mockResolvedValue(remote(after));
    m.flagCancelledOrder.mockRejectedValue(new Error("down"));
    expect(await rejectOrder("order-1")).toBe(outcome);
    expect(m.flagCancelledOrder).toHaveBeenCalledTimes(
      outcome === cancelled ? 1 : 0,
    );
    expect(m.unclaimCheckout).toHaveBeenCalledTimes(seen === "claimed" ? 1 : 0);
    expect(m.transition.mock.calls).toEqual(
      outcome !== "confirmed"
        ? [
            [
              "order-1",
              ["paid_claimed", "pending", "expired"],
              { status: "cancelled", problem: PAYMENT_REJECTED },
            ],
          ]
        : [],
    );
    expect(m.emailVendor.mock.calls).toEqual(
      outcome === "rejected" ? [[claimed(), "payment_not_found"]] : [],
    );
  });

  it("sends no email when another run moved the order first", async () => {
    m.lookupCheckout.mockResolvedValue(remote("pending"));
    m.transition.mockResolvedValue(false);
    expect(await rejectOrder("order-1")).toBe("not_rejectable");
    expect(m.emailVendor).not.toHaveBeenCalled();
  });

  it.each([
    ["lookup", m.lookupCheckout],
    ["unclaim", m.unclaimCheckout],
  ])("leaves the order alone when the %s fails", async (_name, failing) => {
    m.lookupCheckout.mockResolvedValue(remote("claimed"));
    failing.mockRejectedValueOnce(new Error("down"));
    await expect(rejectOrder("order-1")).rejects.toThrow("down");
    expect(m.transition).not.toHaveBeenCalled();
  });

  it("carries on when the unclaim response and the re-check are lost", async () => {
    m.lookupCheckout
      .mockResolvedValueOnce(remote("claimed"))
      .mockResolvedValueOnce(remote("pending"))
      .mockRejectedValue(new Error("down"));
    m.unclaimCheckout.mockRejectedValue(new Error("down"));
    expect(await rejectOrder("order-1")).toBe("rejected");
  });

  it.each([
    ["pending", null],
    ["paid_claimed", "closing as refunded [0a1b]"],
  ] as const)("refuses a %s order (%s)", async (status, problem) => {
    m.getOrder.mockResolvedValue(order({ status, problem }));
    expect(await rejectOrder("order-1")).toBe("not_rejectable");
    expect(m.lookupCheckout).not.toHaveBeenCalled();
  });

  it("flags a payment that still arrives on the rejected order", async () => {
    m.listCancelledCheckouts.mockResolvedValueOnce([
      order({ status: "cancelled", problem: PAYMENT_REJECTED }),
    ]);
    m.lookupCheckout.mockResolvedValue(remote("claimed"));
    await reconcileOpenOrders(CRON);
    expect(m.flagCancelledOrder).toHaveBeenCalledWith(
      "order-1",
      PAID_AFTER_CANCEL,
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
      .mockResolvedValueOnce(remote("confirmed", null, { order_ref: "b" }));
    expect(await reconcileOpenOrders(CRON, "vendor-1")).toEqual({
      checked: 2,
      granted: 1,
      expired: 0,
      failed: 1,
    });
    expect(m.listOpenOrders).toHaveBeenCalledWith("vendor-1");
  });
});

const proPlan = (over: object = {}) =>
  plan({
    slug: "qkit",
    monthlyCents: 1990,
    founderMonthlyCents: 1490,
    ...over,
  });

describe("orderAmountCents interval and founder", () => {
  it.each([
    ["month", false, 1990],
    ["year", false, 19900],
    ["month", true, 1490],
    ["year", true, 14900],
  ] as const)("%s founder=%s costs %i", (interval, founder, cents) => {
    expect(orderAmountCents(proPlan() as never, interval, founder)).toBe(cents);
  });

  it("has no founder price for a plan without one", () => {
    expect(
      orderAmountCents(
        proPlan({ founderMonthlyCents: null }) as never,
        "month",
        true,
      ),
    ).toBeNull();
  });

  it("ignores interval and founder for an event pass", () => {
    const pass = passPlan({ monthlyCents: 0 }) as never;
    expect(orderAmountCents(pass, "year", true)).toBe(1400);
  });
});

describe("startPlanOrder interval and founder", () => {
  const input = {
    vendorId: "vendor-1",
    planSlug: "qkit",
    returnUrl: "https://merqo.test/api/plan-orders/return",
  };

  beforeEach(() => {
    m.loadPlanCatalog.mockResolvedValue([proPlan()]);
    m.findPendingOrder.mockResolvedValue(null);
    m.insertOrder.mockResolvedValue(order({ planSlug: "qkit" }));
  });

  it("locks the yearly founder amount on the order", async () => {
    m.loadFounderOffer.mockResolvedValue({ open: true, spotsLeft: 3 });
    await startPlanOrder({ ...input, interval: "year" });
    expect(m.findPendingOrder).toHaveBeenCalledWith("vendor-1", "qkit", "year");
    expect(m.insertOrder).toHaveBeenCalledWith({
      vendorId: "vendor-1",
      planSlug: "qkit",
      amountCents: 14900,
      interval: "year",
      founder: true,
    });
  });

  it("charges the standard yearly price when the offer is closed", async () => {
    await startPlanOrder({ ...input, interval: "year" });
    expect(m.insertOrder).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 19900, founder: false }),
    );
  });

  it("cancels the other interval's pending order before ordering", async () => {
    m.listOpenOrders.mockResolvedValue([
      order({ id: "old", planSlug: "qkit", interval: "month" }),
    ]);
    await startPlanOrder({ ...input, interval: "year" });
    expect(m.transition).toHaveBeenCalledWith(
      "old",
      ["pending", "paid_claimed"],
      { status: "cancelled" },
    );
    expect(m.insertOrder).toHaveBeenCalled();
  });

  it("refuses when the other interval is already paid or claimed", async () => {
    m.listOpenOrders.mockResolvedValue([
      order({ id: "old", planSlug: "qkit", status: "paid_claimed" }),
    ]);
    const res = await startPlanOrder({ ...input, interval: "year" });
    expect(res.ok).toBe(false);
    expect(m.transition).not.toHaveBeenCalled();
    expect(m.insertOrder).not.toHaveBeenCalled();
  });

  it("refuses when paykit shows the other order as paid", async () => {
    m.listOpenOrders.mockResolvedValue([
      order({ id: "old", planSlug: "qkit" }),
    ]);
    m.lookupCheckout.mockResolvedValue(remote("confirmed"));
    const res = await startPlanOrder({ ...input, interval: "year" });
    expect(res.ok).toBe(false);
    expect(m.insertOrder).not.toHaveBeenCalled();
  });

  it("defaults to monthly", async () => {
    await startPlanOrder(input);
    expect(m.insertOrder).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 1990, interval: "month" }),
    );
  });

  it("treats an event pass as one-off whatever interval is sent", async () => {
    m.loadPlanCatalog.mockResolvedValue([
      plan({
        slug: "event_pass",
        kind: "event_pass",
        monthlyCents: 0,
        eventPass: { priceCents: 1400, durationDays: 3 },
      }),
    ]);
    await startPlanOrder({
      ...input,
      planSlug: "event_pass",
      interval: "year",
    });
    expect(m.insertOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        amountCents: 1400,
        interval: "month",
        founder: false,
      }),
    );
  });
});

describe("granting an interval and founder order", () => {
  const confirmed = () =>
    m.lookupCheckout.mockResolvedValue(
      remote("confirmed", "2026-11-29T00:10:00Z", { amount_cents: 14900 }),
    );

  beforeEach(() => {
    m.loadPlanCatalog.mockResolvedValue([proPlan()]);
    m.getOrder.mockResolvedValue(
      order({
        planSlug: "qkit",
        amountCents: 14900,
        interval: "year",
        founder: true,
      }),
    );
    confirmed();
  });

  it("grants the order's interval, amount and founder flag", async () => {
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.grantSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        interval: "year",
        priceCents: 14900,
        founder: true,
      }),
    );
    expect(m.setProblem).not.toHaveBeenCalledWith(
      "order-1",
      expect.any(String),
    );
  });

  it("grants non-founder at the paid amount and flags a problem when the offer filled", async () => {
    const { FounderCapError } = await import("@/lib/entitlements/store");
    m.grantSubscription
      .mockRejectedValueOnce(new FounderCapError())
      .mockResolvedValueOnce("sub-2");
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.grantSubscription).toHaveBeenLastCalledWith(
      expect.objectContaining({
        interval: "year",
        priceCents: 14900,
        founder: false,
      }),
    );
    expect(m.setProblem).toHaveBeenCalledWith(
      "order-1",
      expect.stringContaining("renew at the catalog price"),
    );
    expect(m.markGranted).toHaveBeenCalledWith("order-1", "sub-2");
  });

  it("does not swallow other grant failures", async () => {
    m.grantSubscription.mockRejectedValue(new Error("db"));
    await expect(reconcileOrder("order-1", run())).rejects.toThrow("db");
    expect(m.grantSubscription).toHaveBeenCalledTimes(1);
  });
});

const DAY = 86_400_000;
const inDays = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString();

const own = (over: object = {}) =>
  held({ planSlug: "tier-a", currentPeriodEnd: inDays(3), ...over });

describe("renewing the same plan", () => {
  const input = {
    vendorId: "vendor-1",
    planSlug: "tier-a",
    returnUrl: "https://merqo.test/api/plan-orders/return",
  };

  beforeEach(() => {
    m.findPendingOrder.mockResolvedValue(null);
    m.insertOrder.mockResolvedValue(order());
  });

  const start = async (sub: object) => {
    m.loadVendorSubscriptions.mockResolvedValue([sub]);
    return startPlanOrder(input);
  };
  const error = async (sub: object) => {
    const res = await start(sub);
    return res.ok ? null : res.error;
  };

  it("refuses more than 7 days early and names both dates", async () => {
    expect(await error(own({ currentPeriodEnd: inDays(8) }))).toMatch(
      /^Active until .+\. You can renew from .+\.$/,
    );
    expect(m.insertOrder).not.toHaveBeenCalled();
  });

  it.each([
    ["inside the last 7 days", {}],
    ["cancelled but still running", { cancelAtPeriodEnd: true }],
    ["in grace", { currentPeriodEnd: inDays(-2) }],
    ["expired", { currentPeriodEnd: inDays(-30) }],
  ])("allows a renewal %s", async (_name, over) => {
    expect((await start(own(over))).ok).toBe(true);
    expect(m.insertOrder).toHaveBeenCalled();
  });

  it.each([
    [
      "paused",
      {
        pauses: [
          {
            startsOn: inDays(-1).slice(0, 10),
            endsOn: inDays(5).slice(0, 10),
          },
        ],
      },
    ],
    ["scheduled to change", { scheduledPlanSlug: "tier-b" }],
  ])("sends a %s plan to contact us", async (_name, over) => {
    expect(await error(own(over))).toMatch(/Contact us/);
    expect(m.createCheckout).not.toHaveBeenCalled();
  });

  it("ignores an expired plan that covers the same kit", async () => {
    m.loadVendorSubscriptions.mockResolvedValue([
      held({ currentPeriodEnd: inDays(-30) }),
    ]);
    expect((await startPlanOrder(input)).ok).toBe(true);
  });

  it("blocks on another plan that is still in grace", async () => {
    expect(await error(held({ currentPeriodEnd: inDays(-2) }))).toMatch(
      /already have an active plan/,
    );
  });

  it("refuses before any money moves while the column is missing", async () => {
    m.periodStartSupported.mockResolvedValue(false);
    expect(await error(own())).toMatch(/already have an active plan/);
    expect(m.insertOrder).not.toHaveBeenCalled();
    expect(m.createCheckout).not.toHaveBeenCalled();
  });

  it("does not ask about the column for a first purchase", async () => {
    m.periodStartSupported.mockResolvedValue(false);
    m.loadVendorSubscriptions.mockResolvedValue([]);
    expect((await startPlanOrder(input)).ok).toBe(true);
    expect(m.periodStartSupported).not.toHaveBeenCalled();
  });

  it.each(["paid_claimed", "confirmed"] as const)(
    "blocks a second order while one is %s",
    async (status) => {
      m.listOpenOrders.mockResolvedValue([order({ id: "other", status })]);
      expect(await error(own())).toMatch(/payment in progress/);
      expect(m.insertOrder).not.toHaveBeenCalled();
    },
  );

  it("reuses a pending order with the current price", async () => {
    m.findPendingOrder.mockResolvedValue(order());
    expect((await start(own())).ok).toBe(true);
    expect(m.transition).not.toHaveBeenCalled();
    expect(m.insertOrder).not.toHaveBeenCalled();
  });

  it.each([
    ["amount", { amountCents: 999 }],
    ["founder flag", { founder: true }],
  ])("replaces a pending order with a stale %s", async (_name, over) => {
    m.findPendingOrder.mockResolvedValue(order({ id: "stale", ...over }));
    expect((await start(own())).ok).toBe(true);
    expect(m.transition).toHaveBeenCalledWith(
      "stale",
      ["pending", "paid_claimed"],
      { status: "cancelled" },
    );
    expect(m.insertOrder).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 1500, founder: false }),
    );
  });

  it("keeps a stale order paykit shows as paid and refuses", async () => {
    m.findPendingOrder.mockResolvedValue(order({ amountCents: 999 }));
    m.lookupCheckout.mockResolvedValue(remote("confirmed"));
    expect(await error(own())).toMatch(/payment in progress/);
    expect(m.insertOrder).not.toHaveBeenCalled();
  });

  it("charges a founder their founder price after the offer closed", async () => {
    m.loadPlanCatalog.mockResolvedValue([proPlan()]);
    m.insertOrder.mockResolvedValue(order({ planSlug: "qkit" }));
    m.loadVendorSubscriptions.mockResolvedValue([
      own({ planSlug: "qkit", founder: true }),
    ]);
    await startPlanOrder({ ...input, planSlug: "qkit" });
    expect(m.insertOrder).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 1490, founder: true }),
    );
  });
});

describe("the period a grant starts", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.lookupCheckout.mockResolvedValue(remote("confirmed"));
  });

  const granted = async (subs: object[]) => {
    m.loadVendorSubscriptions.mockResolvedValue(subs);
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    return m.grantSubscription.mock.lastCall?.[0] as {
      periodStart: Date;
      renewalAnchor: Date;
    };
  };

  it.each([
    ["before the end", 3],
    ["in grace", -2],
  ])("starts at the old period end %s", async (_name, days) => {
    const end = inDays(days);
    const input = await granted([own({ currentPeriodEnd: end })]);
    expect(input.periodStart.toISOString()).toBe(end);
    expect(input.renewalAnchor.toISOString()).toBe(end);
    expect(m.reservePeriodStart).toHaveBeenCalledWith("order-1", end);
  });

  it("starts now once the plan has expired", async () => {
    const before = Date.now();
    const input = await granted([own({ currentPeriodEnd: inDays(-30) })]);
    expect(input.periodStart.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("reuses the fixed start on a retry, so nothing is extended twice", async () => {
    const fixed = inDays(3);
    m.readPeriodStart.mockResolvedValue(fixed);
    // The row already carries the period the crashed run granted.
    const input = await granted([own({ currentPeriodEnd: inDays(33) })]);
    expect(input.periodStart.toISOString()).toBe(fixed);
    expect(m.reservePeriodStart).not.toHaveBeenCalled();
  });

  it("uses the start that won the reservation", async () => {
    const winner = inDays(5);
    m.reservePeriodStart.mockResolvedValue(winner);
    const input = await granted([own()]);
    expect(input.periodStart.toISOString()).toBe(winner);
  });

  it("grants from now and writes nothing while the column is missing", async () => {
    m.readPeriodStart.mockResolvedValue(undefined);
    const before = Date.now();
    const input = await granted([]);
    expect(input.periodStart.getTime()).toBeGreaterThanOrEqual(before);
    expect(m.reservePeriodStart).not.toHaveBeenCalled();
    expect(m.unfinishedGrant).not.toHaveBeenCalled();
  });

  it("waits behind an earlier payment and names it", async () => {
    m.unfinishedGrant.mockResolvedValue("order-0");
    await expect(reconcileOrder("order-1", run())).rejects.toThrow("order-0");
    expect(m.raiseStuckProblem).toHaveBeenCalledWith(
      "order-1",
      "not granted: waiting for order order-0 to be granted first",
    );
    expect(m.reservePeriodStart).not.toHaveBeenCalled();
    expect(m.grantSubscription).not.toHaveBeenCalled();
    expect(m.releaseGrant).toHaveBeenCalledWith("order-1", CLAIM);
  });

  it("clears the waiting note once the order can be granted", async () => {
    m.getOrder.mockResolvedValue(
      order({ status: "confirmed", problem: "waiting for order order-0" }),
    );
    await granted([]);
    expect(m.clearStuckProblem).toHaveBeenCalledWith("order-1");
    expect(m.markGranted).toHaveBeenCalled();
  });

  it("grants nothing when another order takes the start first", async () => {
    m.reservePeriodStart.mockResolvedValue(null);
    m.unfinishedGrant
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("order-0");
    await expect(reconcileOrder("order-1", run())).rejects.toThrow("order-0");
    expect(m.grantSubscription).not.toHaveBeenCalled();
    expect(m.releaseGrant).toHaveBeenCalledWith("order-1", CLAIM);
  });

  it("says so when a finished order already holds the start", async () => {
    m.reservePeriodStart.mockResolvedValue(null);
    await expect(reconcileOrder("order-1", run())).rejects.toThrow(
      "already holds this period start",
    );
    expect(m.grantSubscription).not.toHaveBeenCalled();
  });

  it("reads the period end after checking for an earlier grant", async () => {
    const moved = inDays(33);
    m.loadVendorSubscriptions
      .mockResolvedValueOnce([own()])
      .mockResolvedValue([own({ currentPeriodEnd: moved })]);
    expect(await reconcileOrder("order-1", run())).toBe("granted");
    expect(m.reservePeriodStart).toHaveBeenCalledWith("order-1", moved);
  });

  it("moves an old start when nothing can have been written", async () => {
    m.readPeriodStart.mockResolvedValue(inDays(-5));
    const before = Date.now();
    const input = await granted([]);
    expect(input.periodStart.getTime()).toBeGreaterThanOrEqual(before);
    expect(m.replacePeriodStart).toHaveBeenCalledWith(
      "order-1",
      CLAIM,
      input.periodStart.toISOString(),
    );
  });

  it("does not grant when the claim was lost while moving the start", async () => {
    m.readPeriodStart.mockResolvedValue(inDays(-5));
    m.replacePeriodStart.mockRejectedValue(new Error("claim no longer held"));
    await expect(reconcileOrder("order-1", run())).rejects.toThrow("claim");
    expect(m.grantSubscription).not.toHaveBeenCalled();
  });

  it.each([
    [-5, 1],
    [-0.5, 0],
  ])(
    "keeps a start %d days old that may be written, noting it %i times",
    async (days, notes) => {
      const fixed = inDays(days);
      m.readPeriodStart.mockResolvedValue(fixed);
      const input = await granted([own({ currentPeriodEnd: inDays(25) })]);
      expect(input.periodStart.toISOString()).toBe(fixed);
      expect(m.replacePeriodStart).not.toHaveBeenCalled();
      expect(
        m.setProblem.mock.calls.filter((c) =>
          String(c[1]).includes("check the plan end date"),
        ),
      ).toHaveLength(notes);
    },
  );

  it("refuses without fixing a start, then grants once the other plan ends", async () => {
    m.loadVendorSubscriptions.mockResolvedValue([held()]);
    expect(await reconcileOrder("order-1", run())).toBe("mismatch");
    expect(m.reservePeriodStart).not.toHaveBeenCalled();
    await granted([held({ currentPeriodEnd: inDays(-30) })]);
  });
});

describe("a payment on a cancelled order", () => {
  const cancelled = (over: Partial<PlanOrder> = {}) =>
    order({
      id: "gone",
      status: "cancelled",
      paykitTransactionId: "tx-0",
      ...over,
    });

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.listVendorCancelledCheckouts.mockResolvedValue([cancelled()]);
    m.lookupCheckout.mockResolvedValue(remote("confirmed"));
  });

  const sweep = () => reconcileOpenOrders(CRON, "vendor-1");
  const flaggedNotGranted = () => {
    expect(m.flagCancelledOrder).toHaveBeenCalledWith(
      "gone",
      PAID_AFTER_CANCEL,
    );
    expect(m.claimGrant).not.toHaveBeenCalled();
    expect(m.grantSubscription).not.toHaveBeenCalled();
    expect(m.transition).not.toHaveBeenCalled();
  };

  it.each(["claimed", "confirmed"])(
    "flags it and alerts once when paykit shows %s",
    async (status) => {
      m.lookupCheckout.mockResolvedValue(remote(status));
      await sweep();
      flaggedNotGranted();
      expect(m.listVendorCancelledCheckouts).toHaveBeenCalledWith("vendor-1");
      expect(m.notifyFounder).toHaveBeenCalledTimes(1);
    },
  );

  it("stays quiet when another run already flagged it", async () => {
    m.flagCancelledOrder.mockResolvedValue(false);
    await sweep();
    expect(m.notifyFounder).not.toHaveBeenCalled();
  });

  it("ignores an unpaid one", async () => {
    m.lookupCheckout.mockResolvedValue(remote("pending"));
    await sweep();
    expect(m.flagCancelledOrder).not.toHaveBeenCalled();
  });

  it("counts a failed check and a failed read without throwing", async () => {
    m.lookupCheckout.mockRejectedValue(new Error("paykit down"));
    expect((await sweep()).failed).toBe(1);
    m.listVendorCancelledCheckouts.mockRejectedValue(new Error("db down"));
    expect((await sweep()).failed).toBe(1);
  });

  it.each([
    ["a stale price", { amountCents: 999 }, []],
    ["another interval", null, [{ interval: "year" as const }]],
  ])(
    "catches a payment on an order cancelled for %s",
    async (_name, pending, open) => {
      m.lookupCheckout.mockResolvedValue(remote("pending"));
      m.findPendingOrder.mockResolvedValue(
        pending ? order({ id: "gone", ...pending }) : null,
      );
      m.listOpenOrders.mockResolvedValueOnce(
        open.map((o) => order({ id: "gone", ...o })),
      );
      m.insertOrder.mockResolvedValue(order());
      await startPlanOrder({
        vendorId: "vendor-1",
        planSlug: "tier-a",
        returnUrl: "https://merqo.test/api/plan-orders/return",
      });
      expect(m.transition).toHaveBeenCalledWith(
        "gone",
        ["pending", "paid_claimed"],
        { status: "cancelled" },
      );
      m.transition.mockClear();
      m.lookupCheckout.mockResolvedValue(remote("confirmed"));
      await sweep();
      flaggedNotGranted();
    },
  );
});

describe("two requests ordering at once", () => {
  const input = {
    vendorId: "vendor-1",
    planSlug: "tier-a",
    returnUrl: "https://merqo.test/api/plan-orders/return",
  };

  beforeEach(() => m.insertOrder.mockResolvedValue(null));

  it.each([
    ["holds another interval", null],
    ["has another price", order({ amountCents: 999 })],
  ])("reports a payment in progress when the winner %s", async (_n, winner) => {
    m.findPendingOrder.mockResolvedValueOnce(null).mockResolvedValue(winner);
    const res = await startPlanOrder(input);
    expect(res.ok === false && res.error).toMatch(/payment in progress/);
    expect(m.createCheckout).not.toHaveBeenCalled();
  });
});

describe("a paid order that is not granted", () => {
  // A stand-in for the row, with the same conditions as the store's writes.
  let row: PlanOrder;

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    row = order({ status: "confirmed" });
    m.getOrder.mockImplementation(async () => ({ ...row }));
    m.listOpenOrders.mockImplementation(async () =>
      row.status === "granted" ? [] : [{ ...row }],
    );
    m.setProblem.mockImplementation(async (_id, problem: string | null) => {
      row.problem = problem;
    });
    m.raiseStuckProblem.mockImplementation(async (_id, problem: string) => {
      const first = !row.problem?.startsWith(NOT_GRANTED);
      row.problem = problem;
      return first;
    });
    m.clearStuckProblem.mockImplementation(async () => {
      if (row.problem?.startsWith(NOT_GRANTED)) row.problem = null;
    });
    m.markGranted.mockImplementation(async () => {
      row.status = "granted";
      return true;
    });
    m.lookupCheckout.mockResolvedValue(remote("confirmed"));
  });

  const sweepTwice = async () => [
    await reconcileOpenOrders(CRON),
    await reconcileOpenOrders(CRON),
  ];
  const alertedOnceWith = (reason: string) => {
    expect(m.notifyFounder).toHaveBeenCalledExactlyOnceWith(
      `Plan order order-1 (tier-a) is paid but not granted: ${reason}`,
    );
    expect(row.problem).toBe(`not granted: ${reason}`);
  };

  it("alerts once across sweeps when held behind another order", async () => {
    m.unfinishedGrant.mockResolvedValue("order-0");
    const results = await sweepTwice();
    expect(results.map((r) => r.failed)).toEqual([1, 1]);
    alertedOnceWith("waiting for order order-0 to be granted first");
  });

  it("alerts once across sweeps when refused", async () => {
    m.loadVendorSubscriptions.mockResolvedValue([
      {
        planSlug: "other",
        status: "active",
        currentPeriodEnd: new Date(Date.now() + 86_400_000).toISOString(),
        includedKits: ["qkit"],
      },
    ]);
    await sweepTwice();
    expect(row.status).toBe("confirmed");
    alertedOnceWith("vendor already has an active plan for this kit");
  });

  it("alerts once across sweeps on a paid PayKit mismatch", async () => {
    m.lookupCheckout.mockResolvedValue(
      remote("claimed", null, { amount_cents: 1 }),
    );
    await sweepTwice();
    expect(m.grantSubscription).not.toHaveBeenCalled();
    alertedOnceWith("PayKit amount 1 differs from order 1500");
  });

  it("does not alert for a mismatch on an unpaid order", async () => {
    row = order();
    m.lookupCheckout.mockResolvedValue(
      remote("pending", null, { amount_cents: 1 }),
    );
    await sweepTwice();
    expect(m.notifyFounder).not.toHaveBeenCalled();
    expect(row.problem).toBe("PayKit amount 1 differs from order 1500");
  });

  it("sets a problem and alerts once when the grant throws, then clears it on success", async () => {
    m.grantSubscription.mockRejectedValue(new Error("v@test.sg write failed"));
    const results = await sweepTwice();
    expect(results.map((r) => r.failed)).toEqual([1, 1]);
    alertedOnceWith("the grant failed, check the server logs");
    m.grantSubscription.mockResolvedValue("sub-1");
    expect((await reconcileOpenOrders(CRON)).granted).toBe(1);
    expect(row.problem).toBeNull();
  });

  it("alerts when the grant ran but could not be recorded", async () => {
    m.markGranted.mockRejectedValue(new Error("db down"));
    await expect(reconcileOrder("order-1", run())).rejects.toThrow("db down");
    expect(m.notifyFounder).toHaveBeenCalledTimes(1);
    expect(m.releaseGrant).not.toHaveBeenCalled();
  });

  it("alerts without throwing when the order is no longer confirmed", async () => {
    m.markGranted.mockResolvedValue(false);
    expect(await reconcileOrder("order-1", run())).toBe("mismatch");
    expect(m.notifyFounder).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("order-1 (tier-a) was granted but is no longer"),
    );
    expect(m.setProblem).not.toHaveBeenCalled();
    expect(m.emailVendor).not.toHaveBeenCalled();
    expect(m.clearStuckProblem).not.toHaveBeenCalled();
    expect(m.releaseGrant).not.toHaveBeenCalled();
  });

  it("is not stopped by a failing alert", async () => {
    m.raiseStuckProblem.mockRejectedValue(new Error("db down"));
    m.grantSubscription.mockRejectedValue(new Error("write failed"));
    await expect(reconcileOrder("order-1", run())).rejects.toThrow(
      "write failed",
    );
    expect(m.releaseGrant).toHaveBeenCalled();
  });
});

describe("closeAsRefunded", () => {
  const START = "2026-11-29T00:00:00.000Z";
  const ADMIN = { by: "admin", adminId: "admin-1" } as const;
  const close = () => closeAsRefunded("order-1", ADMIN, NOW);

  beforeEach(() => {
    m.getOrder.mockResolvedValue(order({ status: "confirmed" }));
    m.readPeriodStart.mockResolvedValue(START);
  });

  it("closes under its own claim and frees the period start", async () => {
    expect(await close()).toBe("closed");
    expect(m.closeAsRefundedOrder).toHaveBeenCalledWith("order-1", CLAIM, true);
    expect(m.releaseGrant).not.toHaveBeenCalled();
  });

  it.each(["pending", "paid_claimed", "granted", "cancelled"] as const)(
    "refuses a %s order",
    async (status) => {
      m.getOrder.mockResolvedValue(order({ status }));
      expect(await close()).toBe("not_closable");
      expect(m.claimGrant).not.toHaveBeenCalled();
    },
  );

  it("refuses while a grant holds a live claim", async () => {
    m.claimGrant.mockResolvedValue(null);
    expect(await close()).toBe("in_progress");
    expect(m.reclaimStaleGrant).toHaveBeenCalledWith(
      "order-1",
      new Date(NOW.getTime() - 10 * 60_000).toISOString(),
      ADMIN,
    );
    expect(m.closeAsRefundedOrder).not.toHaveBeenCalled();
  });

  it("refuses when a subscription was written for the order", async () => {
    m.loadVendorSubscriptions.mockResolvedValue([
      { planSlug: "tier-a", currentPeriodStart: "2026-11-29T00:00:00+00:00" },
    ]);
    expect(await close()).toBe("delivered");
    expect(m.closeAsRefundedOrder).not.toHaveBeenCalled();
    expect(m.releaseGrant).toHaveBeenCalledWith("order-1", CLAIM);
  });

  it("closes when only another plan's subscription shares the start", async () => {
    m.loadVendorSubscriptions.mockResolvedValue([
      { planSlug: "other", currentPeriodStart: START },
    ]);
    expect(await close()).toBe("closed");
  });

  it("refuses when an event pass carries the order", async () => {
    m.getOrder.mockResolvedValue(
      order({ status: "confirmed", grantRef: "pass-ref" }),
    );
    m.eventPassExists.mockResolvedValue(true);
    expect(await close()).toBe("delivered");
    expect(m.closeAsRefundedOrder).not.toHaveBeenCalled();
  });

  it("releases the claim when the check fails", async () => {
    m.loadVendorSubscriptions.mockRejectedValue(new Error("db down"));
    expect(await close()).toBe("unfinished");
    expect(m.releaseGrant).toHaveBeenCalledWith("order-1", CLAIM);
  });

  it("leaves a closed order alone when reconciled", async () => {
    m.getOrder.mockResolvedValue(
      order({ status: "cancelled", problem: CLOSED_AS_REFUNDED }),
    );
    expect(await reconcileOrder("order-1", run())).toBe("unchanged");
    expect(m.lookupCheckout).not.toHaveBeenCalled();
  });
});

describe("the sweep over cancelled orders", () => {
  it("flags a payment on an order beyond the first page", async () => {
    const rows = Array.from({ length: 120 }, (_, i) =>
      order({ id: `c${1000 + i}`, status: "cancelled" }),
    );
    m.listCancelledCheckouts.mockImplementation(async (after?: string) =>
      rows.filter((r) => !after || r.id > after).slice(0, 50),
    );
    m.lookupCheckout.mockImplementation(async (id: string) =>
      remote(id === "c1110" ? "confirmed" : "pending"),
    );
    await reconcileOpenOrders(CRON);
    expect(m.lookupCheckout).toHaveBeenCalledTimes(120);
    expect(m.flagCancelledOrder).toHaveBeenCalledExactlyOnceWith(
      "c1110",
      PAID_AFTER_CANCEL,
    );
  });

  it("flags a payment made after an admin cancel", async () => {
    expect(await cancelOrder("order-1")).toBe(true);
    m.listCancelledCheckouts.mockImplementation(async (after?: string) =>
      after ? [] : [order({ status: "cancelled" })],
    );
    m.lookupCheckout.mockResolvedValue(remote("claimed"));
    await reconcileOpenOrders(CRON);
    expect(m.flagCancelledOrder).toHaveBeenCalledWith(
      "order-1",
      PAID_AFTER_CANCEL,
    );
  });
});

describe("the daily order limit", () => {
  const input = {
    vendorId: "vendor-1",
    planSlug: "tier-a",
    returnUrl: "https://merqo.test/api/plan-orders/return",
  };

  beforeEach(() => m.countOrdersSince.mockResolvedValue(10));

  it.each([
    ["no pending order", null],
    ["a pending order at an old price", order({ amountCents: 999 })],
  ])("refuses a new order with %s", async (_name, pending) => {
    m.findPendingOrder.mockResolvedValue(pending);
    const res = await startPlanOrder(input);
    expect(res.ok === false && res.error).toMatch(/too many orders/);
    expect(m.insertOrder).not.toHaveBeenCalled();
    expect(m.createCheckout).not.toHaveBeenCalled();
    expect(m.lookupCheckout).not.toHaveBeenCalled();
    expect(m.transition).not.toHaveBeenCalled();
  });

  it("still reuses a payable pending order", async () => {
    m.findPendingOrder.mockResolvedValue(order());
    expect((await startPlanOrder(input)).ok).toBe(true);
    expect(m.insertOrder).not.toHaveBeenCalled();
  });

  it("counts the last 24 hours", async () => {
    vi.useFakeTimers({ now: NOW });
    await startPlanOrder(input);
    expect(m.countOrdersSince).toHaveBeenCalledWith(
      "vendor-1",
      "2026-11-28T00:00:00.000Z",
    );
    vi.useRealTimers();
  });

  it("allows the tenth order", async () => {
    m.countOrdersSince.mockResolvedValue(9);
    m.findPendingOrder.mockResolvedValue(null);
    m.insertOrder.mockResolvedValue(order());
    expect((await startPlanOrder(input)).ok).toBe(true);
  });
});

describe("the claim alert", () => {
  beforeEach(() => {
    vi.stubEnv("PLAN_ORDERS_RETURN_ORIGIN", "https://merqo.test/x");
    m.lookupCheckout.mockResolvedValue(remote("claimed"));
  });
  afterEach(() => vi.unstubAllEnvs());
  const alert = () => m.notifyFounder.mock.calls[0][0] as string;

  it("is sent once, by the run that wins the move, expired orders too", async () => {
    m.getOrder.mockResolvedValue(order({ status: "expired" }));
    m.transition.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await reconcileOrder("order-1", run())).toBe("claimed");
    expect(await reconcileOrder("order-1", run())).toBe("unchanged");
    expect(m.transition).toHaveBeenCalledWith(
      "order-1",
      ["pending", "expired"],
      { status: "paid_claimed" },
    );
    expect(m.notifyFounder).toHaveBeenCalledTimes(1);
    expect(alert()).toContain("(monthly), S$15.00, order order-1.");
    expect(alert()).toContain("https://merqo.test/admin/plan-orders");
    expect(alert()).not.toContain("v@test.sg");
  });

  it("names no interval for an event pass and no link without an origin", async () => {
    vi.stubEnv("PLAN_ORDERS_RETURN_ORIGIN", "");
    m.getOrder.mockResolvedValue(order({ planSlug: "event_pass" }));
    await reconcileOrder("order-1", run());
    expect(alert()).toContain("Event Pass, S$15.00");
    expect(alert()).not.toMatch(/monthly|\/admin\/plan-orders/);
  });
});

describe("a claim PayKit no longer shows", () => {
  const claimed = (createdAt = NOW.toISOString()) =>
    order({ status: "paid_claimed", createdAt });

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.getOrder.mockResolvedValue(claimed());
    m.lookupCheckout.mockResolvedValue(remote("pending"));
  });

  it.each([
    ["claimed", "moved", "claimed", ["paid_claimed"]],
    ["pending", "moved", "waiting", []],
    [null, "moved", "waiting", []],
    ["down", "moved", "waiting", []],
    [null, "lost", "unchanged", []],
    [null, "blocked", "unchanged", ["cancelled"]],
  ])("rechecks %s after %s: %s", async (second, returned, outcome, moves) => {
    m.returnToPending.mockResolvedValue(returned);
    m.lookupCheckout
      .mockResolvedValueOnce(remote("pending"))
      .mockImplementation(async () => {
        if (second === "down") throw new Error(second);
        return second && remote(second);
      });
    expect(await reconcileOrder("order-1", run())).toBe(outcome);
    expect(m.returnToPending).toHaveBeenCalledWith("order-1");
    expect(m.transition.mock.calls.map((c) => c[2].status)).toEqual(moves);
    expect(m.lookupCheckout).toHaveBeenCalledTimes(
      returned === "moved" ? 2 : 1,
    );
    expect(m.notifyFounder).toHaveBeenCalledTimes(
      outcome === "claimed" ? 1 : 0,
    );
  });

  it("keeps the claim without an answer, and expires it past the deadline", async () => {
    m.lookupCheckout.mockResolvedValue(null);
    expect(await reconcileOrder("order-1", run())).toBe("waiting");
    m.getOrder.mockResolvedValue(claimed("2026-11-01T00:00:00Z"));
    expect(await reconcileOrder("order-1", run())).toBe("expired");
    expect(m.returnToPending).not.toHaveBeenCalled();
  });
});

describe("reconcileFromCallback", () => {
  const cancelled = (problem: string | null = null) =>
    order({ status: "cancelled", problem });

  it("reports an unknown order", async () => {
    m.getOrder.mockResolvedValue(null);
    expect(await reconcileFromCallback("order-1")).toBe("not_found");
    expect(m.lookupCheckout).not.toHaveBeenCalled();
  });

  it("grants a confirmed order as the callback, without an alert", async () => {
    m.lookupCheckout.mockResolvedValue(remote("confirmed"));
    expect(await reconcileFromCallback("order-1")).toBe("handled");
    expect(m.claimGrant).toHaveBeenCalledWith("order-1", expect.any(String), {
      by: "callback",
    });
    expect(m.markGranted).toHaveBeenCalled();
    expect(m.notifyFounder).not.toHaveBeenCalled();
  });

  it.each([
    ["cancelled beforehand", [cancelled()], 1],
    ["cancelled mid-way", [order(), order(), cancelled()], 1],
    ["closed as refunded", [cancelled(CLOSED_AS_REFUNDED)], 0],
  ])("flags a payment on an order %s", async (_name, reads, flags) => {
    for (const read of reads) m.getOrder.mockResolvedValueOnce(read);
    m.getOrder.mockResolvedValue(reads.at(-1));
    m.transition.mockResolvedValue(false);
    m.lookupCheckout.mockResolvedValue(remote("claimed"));
    expect(await reconcileFromCallback("order-1")).toBe("handled");
    expect(m.flagCancelledOrder).toHaveBeenCalledTimes(flags);
    expect(m.claimGrant).not.toHaveBeenCalled();
  });
});
