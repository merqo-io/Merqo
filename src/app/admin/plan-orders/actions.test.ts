import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireMerqoTeam: vi.fn(),
  recordAudit: vi.fn(),
  reconcileOrder: vi.fn(),
  confirmAndGrantOrder: vi.fn(),
  cancelOrder: vi.fn(),
  closeAsRefunded: vi.fn(),
  getOrder: vi.fn(),
  isStuckGrant: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: m.requireMerqoTeam }));
vi.mock("@/lib/admin", () => ({ recordAudit: m.recordAudit }));
vi.mock("@/lib/plan-orders/service", () => ({
  reconcileOrder: m.reconcileOrder,
  confirmAndGrantOrder: m.confirmAndGrantOrder,
  cancelOrder: m.cancelOrder,
  isStuckGrant: m.isStuckGrant,
}));
vi.mock("@/lib/plan-orders/close", () => ({
  closeAsRefunded: m.closeAsRefunded,
}));
vi.mock("@/lib/plan-orders/store", () => ({ getOrder: m.getOrder }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));

import {
  cancelPlanOrderAction,
  checkPlanOrderAction,
  closeRefundedPlanOrderAction,
  confirmPlanOrderAction,
  retryPlanOrderGrantAction,
} from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
  m.requireMerqoTeam.mockResolvedValue({ user: { id: "admin-1" } });
  m.reconcileOrder.mockResolvedValue("granted");
  m.getOrder.mockResolvedValue({ status: "granted", grantRef: "sub-1" });
  m.confirmAndGrantOrder.mockResolvedValue("granted");
  m.cancelOrder.mockResolvedValue(true);
  m.isStuckGrant.mockReturnValue(true);
  m.closeAsRefunded.mockResolvedValue("closed");
});

describe("confirmPlanOrderAction", () => {
  it("confirms, grants and audits", async () => {
    expect(await confirmPlanOrderAction({ id: ID })).toEqual({ success: true });
    expect(m.confirmAndGrantOrder).toHaveBeenCalledWith(ID, {
      actor: { by: "admin", adminId: "admin-1" },
      onConfirmed: expect.any(Function),
    });
    expect(m.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "confirm_plan_order",
      ID,
      { outcome: "granted", status: "granted", grant_ref: "sub-1" },
    );
  });

  it("does nothing with the flag off", async () => {
    vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
    expect((await confirmPlanOrderAction({ id: ID })).success).toBe(false);
    expect(m.confirmAndGrantOrder).not.toHaveBeenCalled();
    expect(m.recordAudit).not.toHaveBeenCalled();
  });

  it("rejects a non-team caller before doing anything", async () => {
    m.requireMerqoTeam.mockRejectedValue(new Error("redirect"));
    await expect(confirmPlanOrderAction({ id: ID })).rejects.toThrow();
    expect(m.confirmAndGrantOrder).not.toHaveBeenCalled();
    expect(m.recordAudit).not.toHaveBeenCalled();
  });

  it("explains a refused order without auditing", async () => {
    m.confirmAndGrantOrder.mockResolvedValue("not_confirmable");
    const res = await confirmPlanOrderAction({ id: ID });
    expect(res).toMatchObject({ success: false });
    expect(m.recordAudit).not.toHaveBeenCalled();
  });

  it("points a stuck confirmed order to Check payment", async () => {
    m.confirmAndGrantOrder.mockResolvedValue("already_confirmed");
    const res = await confirmPlanOrderAction({ id: ID });
    expect(res).toMatchObject({
      success: false,
      error: expect.stringContaining("Check payment"),
    });
  });

  it("audits a dangling paykit transaction", async () => {
    m.confirmAndGrantOrder.mockResolvedValue("paykit_not_found");
    expect((await confirmPlanOrderAction({ id: ID })).success).toBe(false);
    expect(m.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "confirm_plan_order",
      ID,
      { outcome: "paykit_not_found" },
    );
  });

  it("audits the confirmation even when the grant step then throws", async () => {
    m.confirmAndGrantOrder.mockImplementation(
      async (_id: string, opts: { onConfirmed: () => Promise<void> }) => {
        await opts.onConfirmed();
        throw new Error("reconcile failed");
      },
    );
    const res = await confirmPlanOrderAction({ id: ID });
    expect(res.success).toBe(false);
    expect(m.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "confirm_plan_order",
      ID,
      { outcome: "confirmed_in_paykit" },
    );
    expect(console.error).toHaveBeenCalled();
  });

  it("returns a generic error when the service throws", async () => {
    m.confirmAndGrantOrder.mockRejectedValue(new Error("boom"));
    expect(await confirmPlanOrderAction({ id: ID })).toEqual({
      success: false,
      error: "Could not check that. Try again.",
    });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("checkPlanOrderAction", () => {
  it("reconciles and audits the order id with the grant reference", async () => {
    expect(await checkPlanOrderAction({ id: ID })).toEqual({ success: true });
    expect(m.reconcileOrder).toHaveBeenCalledWith(ID, {
      actor: { by: "admin", adminId: "admin-1" },
    });
    expect(m.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "check_plan_order",
      ID,
      {
        outcome: "granted",
        status: "granted",
        grant_ref: "sub-1",
      },
    );
  });

  it("does nothing with the flag off", async () => {
    vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
    expect((await checkPlanOrderAction({ id: ID })).success).toBe(false);
    expect(m.reconcileOrder).not.toHaveBeenCalled();
  });

  it("rejects a malformed id", async () => {
    expect((await checkPlanOrderAction({ id: "nope" })).success).toBe(false);
    expect(m.reconcileOrder).not.toHaveBeenCalled();
  });

  it("reports a paykit failure without throwing", async () => {
    m.reconcileOrder.mockRejectedValue(new Error("paykit down"));
    expect((await checkPlanOrderAction({ id: ID })).success).toBe(false);
  });
});

describe("cancelPlanOrderAction", () => {
  it("cancels and audits", async () => {
    expect(await cancelPlanOrderAction({ id: ID })).toEqual({ success: true });
    expect(m.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "cancel_plan_order",
      ID,
      {},
    );
  });

  it("does nothing with the flag off or a malformed id", async () => {
    expect((await cancelPlanOrderAction({ id: "nope" })).success).toBe(false);
    vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
    expect((await cancelPlanOrderAction({ id: ID })).success).toBe(false);
    expect(m.cancelOrder).not.toHaveBeenCalled();
  });

  it("reports a failure without throwing", async () => {
    m.cancelOrder.mockRejectedValue(new Error("down"));
    expect((await cancelPlanOrderAction({ id: ID })).success).toBe(false);
  });

  it("refuses an order that can no longer be cancelled", async () => {
    m.cancelOrder.mockResolvedValue(false);
    expect((await cancelPlanOrderAction({ id: ID })).success).toBe(false);
    expect(m.recordAudit).not.toHaveBeenCalled();
  });
});

describe("retryPlanOrderGrantAction", () => {
  it("retries a stale claim as the admin and audits it", async () => {
    expect(await retryPlanOrderGrantAction({ id: ID })).toEqual({
      success: true,
    });
    expect(m.reconcileOrder).toHaveBeenCalledWith(ID, {
      actor: { by: "admin", adminId: "admin-1" },
    });
    expect(m.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "retry_plan_order_grant",
      ID,
      expect.objectContaining({ outcome: "granted" }),
    );
  });

  it("refuses while the claim is inside the stale window", async () => {
    m.isStuckGrant.mockReturnValue(false);
    const res = await retryPlanOrderGrantAction({ id: ID });
    expect(res.success).toBe(false);
    expect(m.reconcileOrder).not.toHaveBeenCalled();
    expect(m.recordAudit).not.toHaveBeenCalled();
  });

  it("reports a failed retry without throwing", async () => {
    m.reconcileOrder.mockRejectedValue(new Error("down"));
    expect((await retryPlanOrderGrantAction({ id: ID })).success).toBe(false);
  });

  it("says so when nothing was granted", async () => {
    m.reconcileOrder.mockResolvedValue("unchanged");
    expect((await retryPlanOrderGrantAction({ id: ID })).success).toBe(false);
  });

  it("does nothing with the flag off", async () => {
    vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
    expect((await retryPlanOrderGrantAction({ id: ID })).success).toBe(false);
    expect(m.reconcileOrder).not.toHaveBeenCalled();
  });
});

describe("closeRefundedPlanOrderAction", () => {
  it("closes as the admin and audits it", async () => {
    expect(await closeRefundedPlanOrderAction({ id: ID })).toEqual({
      success: true,
    });
    expect(m.closeAsRefunded).toHaveBeenCalledWith(ID, {
      by: "admin",
      adminId: "admin-1",
    });
    expect(m.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "close_plan_order_as_refunded",
      ID,
      {},
    );
    expect(m.revalidatePath).toHaveBeenCalledWith("/admin/plan-orders");
  });

  it.each([
    ["not_closable", /confirmed order/],
    ["in_progress", /still in progress/],
    ["delivered", /already has/],
    ["unfinished", /not closed yet.*will not be granted/],
  ])("explains a %s refusal without auditing", async (outcome, message) => {
    m.closeAsRefunded.mockResolvedValue(outcome);
    const res = await closeRefundedPlanOrderAction({ id: ID });
    expect(res.success === false && res.error).toMatch(message);
    expect(m.recordAudit).not.toHaveBeenCalled();
  });

  it("does nothing with the flag off or a malformed id", async () => {
    expect((await closeRefundedPlanOrderAction({ id: "nope" })).success).toBe(
      false,
    );
    vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
    expect((await closeRefundedPlanOrderAction({ id: ID })).success).toBe(
      false,
    );
    expect(m.closeAsRefunded).not.toHaveBeenCalled();
  });

  it("rejects a non-team caller before doing anything", async () => {
    m.requireMerqoTeam.mockRejectedValue(new Error("redirect"));
    await expect(closeRefundedPlanOrderAction({ id: ID })).rejects.toThrow();
    expect(m.closeAsRefunded).not.toHaveBeenCalled();
  });

  it("says the order is not closed when closing fails", async () => {
    m.closeAsRefunded.mockRejectedValue(new Error("down"));
    const res = await closeRefundedPlanOrderAction({ id: ID });
    expect(res.success === false && res.error).toMatch(
      /NOT closed.*may still be granted.*again now/,
    );
    expect(m.recordAudit).not.toHaveBeenCalled();
  });
});
