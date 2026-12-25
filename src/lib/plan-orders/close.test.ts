import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanOrder } from "./store";

const m = vi.hoisted(() => ({
  getOrder: vi.fn(),
  claimGrant: vi.fn(),
  reclaimStaleGrant: vi.fn(),
  releaseGrant: vi.fn(),
  markGranted: vi.fn(),
  setProblem: vi.fn(),
  raiseStuckProblem: vi.fn(),
  clearStuckProblem: vi.fn(),
  clearGrantedMarker: vi.fn(),
  markAlertUnsent: vi.fn(),
  markClosing: vi.fn(),
  removeClosingMarker: vi.fn(),
  closeAsRefundedOrder: vi.fn(),
  flagCancelledOrder: vi.fn(),
  listOpenOrders: vi.fn(),
  listCancelledCheckouts: vi.fn(),
  findPendingOrder: vi.fn(),
  insertOrder: vi.fn(),
  countOrdersSince: vi.fn(),
  transition: vi.fn(),
  loadVendorSubscriptions: vi.fn(),
  eventPassExists: vi.fn(),
  grantSubscription: vi.fn(),
  lookupCheckout: vi.fn(),
  confirmCheckout: vi.fn(),
  createCheckout: vi.fn(),
  notifyFounder: vi.fn(),
}));
vi.mock("@/lib/pricing/catalog", () => ({
  loadPlanCatalog: async () => [
    {
      slug: "tier-a",
      kind: "kit",
      monthlyCents: 1500,
      includedKits: ["qkit"],
      active: true,
      eventPass: null,
    },
  ],
}));
vi.mock("@/lib/entitlements/founder-pricing", () => ({
  loadFounderPricing: async () => null,
}));
vi.mock("@/lib/entitlements/store", () => ({
  FounderCapError: class FounderCapError extends Error {},
  FounderClosedError: class FounderClosedError extends Error {},
  grantSubscription: m.grantSubscription,
  loadVendorSubscriptions: m.loadVendorSubscriptions,
  mintEventPass: vi.fn(),
}));
vi.mock("@/lib/entitlements/push", () => ({
  syncVendorEntitlements: vi.fn(),
}));
vi.mock("@/lib/founder-alert", () => ({ notifyFounder: m.notifyFounder }));
vi.mock("@/lib/paykit/client", () => ({
  confirmCheckout: m.confirmCheckout,
  createCheckout: m.createCheckout,
  lookupCheckout: m.lookupCheckout,
}));
vi.mock("./store", () => ({
  getOrder: m.getOrder,
  claimGrant: m.claimGrant,
  reclaimStaleGrant: m.reclaimStaleGrant,
  releaseGrant: m.releaseGrant,
  markGranted: m.markGranted,
  setProblem: m.setProblem,
  listOpenOrders: m.listOpenOrders,
  listCancelledCheckouts: m.listCancelledCheckouts,
  listVendorCancelledCheckouts: vi.fn(),
  findPendingOrder: m.findPendingOrder,
  insertOrder: m.insertOrder,
  countOrdersSince: m.countOrdersSince,
  transition: m.transition,
  eventPassExists: m.eventPassExists,
  periodStartSupported: async () => true,
  readPeriodStart: async () => null,
  reservePeriodStart: async (_id: string, start: string) => start,
  replacePeriodStart: vi.fn(),
  unfinishedGrant: async () => null,
  reserveGrantRef: vi.fn(),
  setCheckout: vi.fn(),
  vendorEmail: async () => null,
}));
vi.mock("./stuck-store", () => ({
  raiseStuckProblem: m.raiseStuckProblem,
  flagCancelledOrder: m.flagCancelledOrder,
  clearStuckProblem: m.clearStuckProblem,
  clearGrantedMarker: m.clearGrantedMarker,
  markAlertUnsent: m.markAlertUnsent,
  markClosing: m.markClosing,
  removeClosingMarker: m.removeClosingMarker,
  closeAsRefundedOrder: m.closeAsRefundedOrder,
}));

import {
  cancelOrder,
  confirmAndGrantOrder,
  reconcileOpenOrders,
  reconcileOrder,
  startPlanOrder,
} from "./service";
import { closeAsRefunded } from "./close";
import {
  ALERT_NOT_SENT,
  CLOSED_AS_REFUNDED,
  CLOSING_AS_REFUNDED,
  isClosing,
  NOT_GRANTED,
  problemBeforeClosing,
  PAID_AFTER_CANCEL,
} from "./problems";

const ADMIN = { by: "admin", adminId: "admin-1" } as const;
const CRON = { by: "cron" } as const;
const MISMATCH = `${NOT_GRANTED}PayKit amount 1 differs from order 1500`;

const order = (over: Partial<PlanOrder> = {}): PlanOrder => ({
  id: "order-1",
  vendorId: "vendor-1",
  planSlug: "tier-a",
  amountCents: 1500,
  interval: "month",
  founder: false,
  status: "confirmed",
  paykitTransactionId: "tx-1",
  payUrl: null,
  grantRef: null,
  createdAt: new Date().toISOString(),
  confirmedAt: null,
  grantedAt: null,
  grantedBy: null,
  grantedByAdminId: null,
  problem: null,
  ...over,
});

const remote = (status: string, amountCents = 1500) => ({
  transaction_id: "tx-1",
  status,
  amount_cents: amountCents,
  order_ref: "order-1",
  confirmed_at: null,
});

/** A stand-in for the row, with the same conditions as the stores' writes. */
let row: PlanOrder;

const open = () => !["granted", "cancelled"].includes(row.status);
const closing = () => row.problem?.startsWith(CLOSING_AS_REFUNDED) ?? false;
const claim = () => {
  row.status = "confirmed";
  row.grantedAt = new Date().toISOString();
  return row.grantedAt;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  row = order();
  m.getOrder.mockImplementation(async () => ({ ...row }));
  m.listOpenOrders.mockImplementation(async () => (open() ? [{ ...row }] : []));
  m.listCancelledCheckouts.mockImplementation(async (after?: string) =>
    !after &&
    row.status === "cancelled" &&
    row.problem !== PAID_AFTER_CANCEL &&
    row.problem !== CLOSED_AS_REFUNDED
      ? [{ ...row }]
      : [],
  );
  m.claimGrant.mockImplementation(async () =>
    open() && !row.grantedAt ? claim() : null,
  );
  m.reclaimStaleGrant.mockImplementation(async (_id, staleBefore: string) =>
    row.status === "confirmed" && row.grantedAt && row.grantedAt <= staleBefore
      ? claim()
      : null,
  );
  m.releaseGrant.mockImplementation(async (_id, claimedAt: string) => {
    if (row.grantedAt === claimedAt) row.grantedAt = null;
  });
  m.markGranted.mockImplementation(async () => {
    row.status = "granted";
    return true;
  });
  m.setProblem.mockImplementation(async (_id, problem: string | null) => {
    if (row.status !== "cancelled" && !closing()) row.problem = problem;
  });
  m.raiseStuckProblem.mockImplementation(async (_id, problem: string) => {
    if (!open() || closing()) return false;
    const stuck = row.problem?.startsWith(NOT_GRANTED);
    const first = !stuck || row.problem!.endsWith(ALERT_NOT_SENT);
    row.problem = problem;
    return first;
  });
  m.clearStuckProblem.mockImplementation(async () => {
    if (row.problem?.startsWith(NOT_GRANTED)) row.problem = null;
  });
  m.clearGrantedMarker.mockImplementation(async () => {
    if (row.status === "granted" && row.problem && closing()) {
      row.problem = problemBeforeClosing(row.problem);
    }
  });
  m.markAlertUnsent.mockImplementation(async (_id, problem: string) => {
    row.problem = `${problem}${ALERT_NOT_SENT}`;
  });
  m.flagCancelledOrder.mockImplementation(async (_id, problem: string) => {
    if (row.problem === problem) return false;
    row.problem = problem;
    return true;
  });
  m.markClosing.mockImplementation(
    async (_id, previous: string | null, marker: string) => {
      if (!open() || row.problem !== previous) return false;
      row.problem = marker;
      return true;
    },
  );
  m.removeClosingMarker.mockImplementation(
    async (_id, marker: string, problem: string | null) => {
      if (row.problem === marker) row.problem = problem;
    },
  );
  m.closeAsRefundedOrder.mockImplementation(async (_id, claimedAt: string) => {
    if (row.status !== "confirmed" || row.grantedAt !== claimedAt) {
      return false;
    }
    row.status = "cancelled";
    row.problem = CLOSED_AS_REFUNDED;
    row.grantedAt = null;
    return true;
  });
  m.lookupCheckout.mockResolvedValue(remote("confirmed"));
  m.loadVendorSubscriptions.mockResolvedValue([]);
  m.eventPassExists.mockResolvedValue(false);
  m.grantSubscription.mockResolvedValue("sub-1");
  m.notifyFounder.mockResolvedValue(true);
});

const later = () => new Date(Date.now() + 11 * 60_000);

describe("a close that dies part way", () => {
  it("leaves an order never granted when it dies after the marker", async () => {
    row.problem = CLOSING_AS_REFUNDED;
    await reconcileOpenOrders(CRON);
    expect(m.grantSubscription).not.toHaveBeenCalled();
    expect(m.claimGrant).not.toHaveBeenCalled();
    expect(row.problem).toBe(CLOSING_AS_REFUNDED);
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("closed");
    expect(row.status).toBe("cancelled");
  });

  it("is never granted from a stale claim and can be closed", async () => {
    row.problem = CLOSING_AS_REFUNDED;
    row.grantedAt = new Date().toISOString();
    await reconcileOrder("order-1", { actor: CRON, now: later() });
    expect(m.grantSubscription).not.toHaveBeenCalled();
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("in_progress");
    expect(isClosing(row.problem)).toBe(true);
    expect(await closeAsRefunded("order-1", ADMIN, later())).toBe("closed");
  });

  it("keeps the marker when the close write fails, then completes", async () => {
    row.problem = "a note";
    m.closeAsRefundedOrder.mockRejectedValueOnce(new Error("down"));
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("unfinished");
    expect(isClosing(row.problem)).toBe(true);
    expect(problemBeforeClosing(row.problem!)).toBe("a note");
    expect(row.grantedAt).toBeNull();
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("closed");
  });

  it("throws, claiming nothing, when the marker cannot be written", async () => {
    m.markClosing.mockRejectedValue(new Error("down"));
    await expect(closeAsRefunded("order-1", ADMIN)).rejects.toThrow("down");
    expect(m.claimGrant).not.toHaveBeenCalled();
  });

  it("stays unfinished when a retry cannot swap the marker", async () => {
    row.problem = CLOSING_AS_REFUNDED;
    m.markClosing.mockRejectedValue(new Error("down"));
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("unfinished");
    expect(m.claimGrant).not.toHaveBeenCalled();
  });

  it.each([null, CLOSING_AS_REFUNDED])(
    "claims nothing when the problem %s changed under it",
    async (problem) => {
      row.problem = problem;
      m.markClosing.mockResolvedValue(false);
      expect(await closeAsRefunded("order-1", ADMIN)).toBe("in_progress");
      expect(m.claimGrant).not.toHaveBeenCalled();
    },
  );

  it("claims nothing when a first marker does not land", async () => {
    m.markClosing.mockResolvedValue(false);
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("in_progress");
    expect(m.claimGrant).not.toHaveBeenCalled();
  });
});

describe("a grant racing the close", () => {
  it("releases without granting when the marker lands after its read", async () => {
    m.claimGrant.mockImplementationOnce(async () => {
      row.problem = CLOSING_AS_REFUNDED;
      return claim();
    });
    expect(await reconcileOrder("order-1", { actor: CRON })).toBe("unchanged");
    expect(m.grantSubscription).not.toHaveBeenCalled();
    expect(row.grantedAt).toBeNull();
    expect(row.status).toBe("confirmed");
  });

  it("releases without granting while the marker is on at its re-read", async () => {
    let refused: string | undefined;
    const read = m.getOrder.getMockImplementation()!;
    m.claimGrant.mockImplementationOnce(async () => {
      const claimedAt = claim();
      // The admin's close starts between the claim and the grant's re-read.
      m.getOrder.mockImplementationOnce(async () => {
        m.removeClosingMarker.mockImplementationOnce(async () => undefined);
        refused = await closeAsRefunded("order-1", ADMIN);
        return read();
      });
      return claimedAt;
    });
    await reconcileOrder("order-1", { actor: CRON });
    expect(refused).toBe("in_progress");
    expect(m.grantSubscription).not.toHaveBeenCalled();
  });

  it("grants once a refused close has removed its marker", async () => {
    let refused: string | undefined;
    const read = m.getOrder.getMockImplementation()!;
    m.claimGrant.mockImplementationOnce(async () => {
      const claimedAt = claim();
      m.getOrder.mockImplementationOnce(async () => {
        refused = await closeAsRefunded("order-1", ADMIN);
        return read();
      });
      return claimedAt;
    });
    expect(await reconcileOrder("order-1", { actor: CRON })).toBe("granted");
    expect(refused).toBe("in_progress");
    expect(row.problem).toBeNull();
  });

  it.each([
    [null, null],
    ["a note", "a note"],
    [`${NOT_GRANTED}held`, null],
  ])(
    "leaves no marker on a granted order (over %s)",
    async (previous, kept) => {
      m.grantSubscription.mockImplementationOnce(async () => {
        row.problem = previous
          ? `${CLOSING_AS_REFUNDED}, was: ${previous}`
          : CLOSING_AS_REFUNDED;
        return "sub-1";
      });
      await reconcileOrder("order-1", { actor: CRON });
      expect(row.status).toBe("granted");
      expect(row.problem).toBe(kept);
    },
  );

  it("lets a grant already running finish and restores the problem", async () => {
    row.problem = "a note";
    row.grantedAt = new Date().toISOString();
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("in_progress");
    expect(row.problem).toBe("a note");
  });

  it("releases its claim when the re-read fails", async () => {
    m.getOrder
      .mockResolvedValueOnce(order())
      .mockRejectedValueOnce(new Error("down"));
    await expect(reconcileOrder("order-1", { actor: CRON })).rejects.toThrow(
      "down",
    );
    expect(row.grantedAt).toBeNull();
  });
});

describe("two closes of one order", () => {
  const swept = async () => {
    await reconcileOrder("order-1", { actor: CRON, now: later() });
    expect(m.grantSubscription).not.toHaveBeenCalled();
  };

  it("keeps the retry's marker when the first attempt is refused", async () => {
    let claimed!: () => void;
    let fail!: () => void;
    const bHoldsClaim = new Promise<void>((resolve) => (claimed = resolve));
    const gate = new Promise<void>((resolve) => (fail = resolve));
    let second!: Promise<string>;
    m.closeAsRefundedOrder.mockImplementationOnce(async () => {
      claimed();
      await gate;
      throw new Error("down");
    });
    // The second attempt reads the first's marker and claims ahead of it.
    m.claimGrant.mockImplementationOnce(async () => {
      second = closeAsRefunded("order-1", ADMIN);
      await bHoldsClaim;
      return null;
    });
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("in_progress");
    expect(isClosing(row.problem)).toBe(true);
    fail();
    expect(await second).toBe("unfinished");
    expect(isClosing(row.problem)).toBe(true);
    await swept();
  });

  it("keeps a marker when the first attempt claims and then fails", async () => {
    let second: string | undefined;
    m.claimGrant.mockImplementationOnce(async () => {
      const claimedAt = claim();
      second = await closeAsRefunded("order-1", ADMIN);
      return claimedAt;
    });
    m.closeAsRefundedOrder.mockRejectedValueOnce(new Error("down"));
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("unfinished");
    expect(second).toBe("in_progress");
    expect(isClosing(row.problem)).toBe(true);
    await swept();
  });
});

describe("a refused close", () => {
  const subscribed = () => {
    m.loadVendorSubscriptions.mockResolvedValue([]);
    m.eventPassExists.mockResolvedValue(true);
    row.grantRef = "pass-1";
  };

  it.each([null, "a note", `${NOT_GRANTED}held`])(
    "restores %s once the vendor has the plan",
    async (previous) => {
      subscribed();
      row.problem = previous;
      expect(await closeAsRefunded("order-1", ADMIN)).toBe("delivered");
      expect(row.problem).toBe(previous);
      expect(row.grantedAt).toBeNull();
    },
  );

  it("restores the problem from before a close that died", async () => {
    subscribed();
    row.problem = `${CLOSING_AS_REFUNDED}, was: a note`;
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("delivered");
    expect(row.problem).toBe("a note");
  });
});

describe("while an order is being closed", () => {
  beforeEach(() => {
    row = order({ status: "paid_claimed", problem: CLOSING_AS_REFUNDED });
  });

  it("is not confirmed or cancelled", async () => {
    expect(await confirmAndGrantOrder("order-1", { actor: ADMIN })).toBe(
      "closing",
    );
    expect(await cancelOrder("order-1")).toBe(false);
    expect(m.confirmCheckout).not.toHaveBeenCalled();
    expect(m.transition).not.toHaveBeenCalled();
  });

  it("is not offered for payment again", async () => {
    row.status = "pending";
    m.findPendingOrder.mockResolvedValue(row);
    m.countOrdersSince.mockResolvedValue(0);
    const res = await startPlanOrder({
      vendorId: "vendor-1",
      planSlug: "tier-a",
      returnUrl: "https://merqo.test/r",
    });
    expect(res.ok).toBe(false);
    expect(m.createCheckout).not.toHaveBeenCalled();
  });
});

describe("closing a mismatched order", () => {
  it.each(["pending", "paid_claimed"] as const)(
    "closes a %s order carrying the mismatch",
    async (status) => {
      row = order({ status, problem: MISMATCH });
      expect(await closeAsRefunded("order-1", ADMIN)).toBe("closed");
      expect(row.status).toBe("cancelled");
    },
  );

  it("closes an expired order carrying the mismatch", async () => {
    row = order({ status: "expired", problem: MISMATCH });
    expect(await closeAsRefunded("order-1", ADMIN)).toBe("closed");
    expect(row.status).toBe("cancelled");
  });

  it.each([null, "a note", `${NOT_GRANTED}held`, "PayKit amount 1 differs"])(
    "refuses a pending, paid or expired order with problem %s",
    async (problem) => {
      for (const status of ["pending", "paid_claimed", "expired"] as const) {
        row = order({ status, problem });
        expect(await closeAsRefunded("order-1", ADMIN)).toBe("not_closable");
      }
      expect(m.markClosing).not.toHaveBeenCalled();
    },
  );
});

describe("a founder alert that did not send", () => {
  beforeEach(() => m.notifyFounder.mockResolvedValueOnce(false));

  it("is sent again once for a stuck order", async () => {
    m.lookupCheckout.mockResolvedValue(remote("claimed", 1));
    await reconcileOpenOrders(CRON);
    expect(row.problem).toBe(`${MISMATCH}${ALERT_NOT_SENT}`);
    await reconcileOpenOrders(CRON);
    expect(row.problem).toBe(MISMATCH);
    await reconcileOpenOrders(CRON);
    expect(m.notifyFounder).toHaveBeenCalledTimes(2);
  });

  it("is sent again once for a paid cancelled order", async () => {
    row = order({ status: "cancelled" });
    await reconcileOpenOrders(CRON);
    expect(row.problem).toBe(`${PAID_AFTER_CANCEL}${ALERT_NOT_SENT}`);
    await reconcileOpenOrders(CRON);
    expect(row.problem).toBe(PAID_AFTER_CANCEL);
    await reconcileOpenOrders(CRON);
    expect(m.notifyFounder).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["stuck", "confirmed", MISMATCH],
    ["paid cancelled", "cancelled", PAID_AFTER_CANCEL],
  ] as const)(
    "keeps retrying a %s order until one send works",
    async (_name, status, problem) => {
      row = order({ status });
      if (status === "confirmed") {
        m.lookupCheckout.mockResolvedValue(remote("claimed", 1));
      }
      m.notifyFounder.mockResolvedValueOnce(false);
      await reconcileOpenOrders(CRON);
      await reconcileOpenOrders(CRON);
      expect(row.problem).toBe(`${problem}${ALERT_NOT_SENT}`);
      await reconcileOpenOrders(CRON);
      expect(row.problem).toBe(problem);
      await reconcileOpenOrders(CRON);
      expect(m.notifyFounder).toHaveBeenCalledTimes(3);
    },
  );

  it("never throws when the mark fails", async () => {
    row = order({ status: "cancelled" });
    m.markAlertUnsent.mockRejectedValue(new Error("down"));
    expect((await reconcileOpenOrders(CRON)).failed).toBe(0);
  });
});
