import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireMerqoTeam: vi.fn(),
  findVendorId: vi.fn(),
  setRevenueConfig: vi.fn(),
  insertPayment: vi.fn(),
  deletePayment: vi.fn(),
  findPayment: vi.fn(),
  revalidatePath: vi.fn(),
  insertAudit: vi.fn(),
}));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: mocks.requireMerqoTeam }));
vi.mock("@/lib/entitlements/store", () => ({
  findVendorId: mocks.findVendorId,
}));
vi.mock("@/lib/entitlements/billing-config", () => ({
  setRevenueConfig: mocks.setRevenueConfig,
}));
vi.mock("@/lib/entitlements/ledger", () => ({
  PAYMENT_METHODS: ["paynow", "bank_transfer", "other"],
  insertPayment: mocks.insertPayment,
  deletePayment: mocks.deletePayment,
  findPayment: mocks.findPayment,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({ from: () => ({ insert: mocks.insertAudit }) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import {
  deletePaymentAction,
  recordPaymentAction,
  setRevenueCapAction,
} from "./payment-actions";

// Every row the runner appended to the audit log, in order.
const auditRows = () =>
  mocks.insertAudit.mock.calls.map(
    ([row]) =>
      row as {
        action: string;
        target_id: string | null;
        detail: Record<string, unknown>;
      },
  );

const PAYMENT = {
  email: " Vendor@Test.SG ",
  amount: "1234.56",
  date: "2026-03-01",
  method: "paynow" as const,
  reference: "",
  note: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.requireMerqoTeam.mockResolvedValue({ user: { id: "admin-1" } });
  mocks.insertAudit.mockResolvedValue({ error: null });
  mocks.setRevenueConfig.mockResolvedValue(undefined);
  mocks.insertPayment.mockResolvedValue(undefined);
  mocks.deletePayment.mockResolvedValue(undefined);
  mocks.revalidatePath.mockReset();
  mocks.findVendorId.mockResolvedValue("vendor-1");
  mocks.findPayment.mockResolvedValue({
    vendorId: "vendor-1",
    amountCents: 123456,
    receivedOn: "2026-03-01",
  });
});

describe("auth", () => {
  it("stops every action when the caller is not on the team", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("nope"));
    await expect(
      setRevenueCapAction({ cap: "", windowStart: "" }),
    ).rejects.toThrow();
    await expect(recordPaymentAction(PAYMENT)).rejects.toThrow();
    await expect(
      deletePaymentAction({ id: "5f0d2f0e-8c3b-4c53-9c7e-0b0f5d3e9a11" }),
    ).rejects.toThrow();
    expect(mocks.setRevenueConfig).not.toHaveBeenCalled();
    expect(mocks.insertPayment).not.toHaveBeenCalled();
    expect(mocks.deletePayment).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([]);
  });
});

describe("setRevenueCapAction", () => {
  const save = (
    over: { cap?: string; windowStart?: string; reason?: string } = {},
  ) =>
    setRevenueCapAction({
      cap: "1234.56",
      windowStart: "2026-02-01",
      reason: "Threshold",
      ...over,
    });
  const outcomes = () => auditRows().map((r) => r.detail.outcome);
  const FAILED = { success: false, error: "Could not save that. Try again." };

  it("stores the cap in cents between two rows without the amount", async () => {
    mocks.setRevenueConfig.mockImplementation(() => {
      expect(outcomes()).toEqual(["started"]);
      return Promise.resolve();
    });

    expect(await save()).toEqual({ success: true });

    expect(mocks.setRevenueConfig).toHaveBeenCalledWith({
      capCents: 123456,
      windowStart: "2026-02-01",
    });
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(auditRows()[0]).toMatchObject({
      action: "merqo.billing.set-revenue-cap",
      target_id: null,
      detail: {
        cap_set: true,
        window_start: "2026-02-01",
        reason: "Threshold",
      },
    });
    expect(JSON.stringify(auditRows())).not.toContain("1234");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/billing");
  });

  it("clears the cap and window with empty values", async () => {
    await save({ cap: "", windowStart: "" });
    expect(mocks.setRevenueConfig).toHaveBeenCalledWith({
      capCents: null,
      windowStart: null,
    });
    expect(auditRows()[0].detail).toMatchObject({
      cap_set: false,
      window_start: null,
    });
  });

  it("rejects a zero, malformed or oversized cap and a bad date", async () => {
    for (const input of [
      { cap: "0" },
      { cap: "1.234" },
      { cap: "99999999999" },
      { windowStart: "2026-02-31" },
    ]) {
      expect((await save(input)).success).toBe(false);
    }
    expect(mocks.setRevenueConfig).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([]);
  });

  it("needs a reason", async () => {
    expect(await save({ reason: " " })).toEqual({
      success: false,
      error: "Enter a reason for this action.",
    });
    expect(mocks.setRevenueConfig).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([]);
  });

  it("does not call the store when the started row cannot be saved", async () => {
    mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });

    expect((await save()).success).toBe(false);
    expect(mocks.setRevenueConfig).not.toHaveBeenCalled();
  });

  it("reports a write failure", async () => {
    mocks.setRevenueConfig.mockRejectedValue(new Error("db"));

    expect(await save()).toEqual(FAILED);
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("stays a success when the refresh after the write throws", async () => {
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("cache");
    });

    expect(await save()).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });
});

describe("recordPaymentAction", () => {
  const detail = {
    amount_cents: 123456,
    received_on: "2026-03-01",
    method: "paynow",
  };

  it("records cents against the looked-up vendor", async () => {
    expect(await recordPaymentAction(PAYMENT)).toEqual({ success: true });
    expect(mocks.findVendorId).toHaveBeenCalledWith("vendor@test.sg");
    expect(mocks.insertPayment).toHaveBeenCalledWith({
      vendorId: "vendor-1",
      amountCents: 123456,
      receivedOn: "2026-03-01",
      method: "paynow",
      reference: null,
      note: null,
      recordedBy: "admin-1",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/vendors/vendor-1",
    );
  });

  it("logs a started and a completed row around the write", async () => {
    mocks.insertPayment.mockImplementation(() => {
      expect(auditRows()).toHaveLength(1);
      return Promise.resolve();
    });
    await recordPaymentAction({ ...PAYMENT, reference: "r1", note: "n" });
    const [started, completed] = auditRows();
    expect(started).toMatchObject({
      action: "merqo.payment.record",
      target_id: "vendor-1",
    });
    expect(started.detail).toEqual({
      ...detail,
      outcome: "started",
      correlationId: expect.any(String),
    });
    expect(completed.detail).toEqual({
      ...started.detail,
      outcome: "completed",
    });
    expect(auditRows()).toHaveLength(2);
  });

  it("does not write when the audit log cannot be written", async () => {
    mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });
    expect((await recordPaymentAction(PAYMENT)).success).toBe(false);
    expect(mocks.insertPayment).not.toHaveBeenCalled();
  });

  it("keeps a reference and note", async () => {
    await recordPaymentAction({ ...PAYMENT, reference: " r1 ", note: " n " });
    expect(mocks.insertPayment).toHaveBeenCalledWith(
      expect.objectContaining({ reference: "r1", note: "n" }),
    );
  });

  it("rejects invalid input without an audit row", async () => {
    for (const bad of [
      { ...PAYMENT, amount: "0" },
      { ...PAYMENT, amount: "1.999" },
      { ...PAYMENT, email: "nope" },
      { ...PAYMENT, date: "2026-13-01" },
      { ...PAYMENT, method: "cash" as "paynow" },
    ]) {
      expect((await recordPaymentAction(bad)).success).toBe(false);
    }
    expect(mocks.insertPayment).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([]);
  });

  it("fails when the vendor has no account", async () => {
    mocks.findVendorId.mockResolvedValue(null);
    expect(await recordPaymentAction(PAYMENT)).toEqual({
      success: false,
      error: "That vendor has no Merqo account yet.",
    });
    expect(mocks.insertPayment).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([]);
  });

  it("logs a failed row when the insert fails", async () => {
    mocks.insertPayment.mockRejectedValue(new Error("db"));
    expect(await recordPaymentAction(PAYMENT)).toEqual({
      success: false,
      error: "Could not save that. Try again.",
    });
    expect(auditRows().map((r) => r.detail.outcome)).toEqual([
      "started",
      "failed",
    ]);
  });

  it("still records completed when the refresh fails after the write", async () => {
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("cache");
    });
    expect(await recordPaymentAction(PAYMENT)).toEqual({ success: true });
    expect(auditRows()[1].detail.outcome).toBe("completed");
  });
});

describe("deletePaymentAction", () => {
  const id = "5f0d2f0e-8c3b-4c53-9c7e-0b0f5d3e9a11";
  const input = { id, email: "v@t.sg", reason: "entered twice" };

  it("deletes and refreshes between a started and a completed row", async () => {
    expect(await deletePaymentAction(input)).toEqual({ success: true });
    expect(mocks.deletePayment).toHaveBeenCalledWith(id);
    const [started, completed] = auditRows();
    expect(started).toMatchObject({
      action: "merqo.payment.delete",
      target_id: "vendor-1",
    });
    expect(started.detail).toEqual({
      payment_id: id,
      amount_cents: 123456,
      received_on: "2026-03-01",
      reason: "entered twice",
      outcome: "started",
      correlationId: expect.any(String),
    });
    expect(completed.detail).toEqual({
      ...started.detail,
      outcome: "completed",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/vendors/vendor-1",
    );
  });

  it("refuses a missing or blank reason", async () => {
    for (const reason of [undefined, "  "]) {
      expect(await deletePaymentAction({ id, reason })).toEqual({
        success: false,
        error: "Enter a reason for this action.",
      });
    }
    expect(mocks.deletePayment).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([]);
  });

  it("does not delete when the audit log cannot be written", async () => {
    mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });
    expect((await deletePaymentAction(input)).success).toBe(false);
    expect(mocks.deletePayment).not.toHaveBeenCalled();
  });

  it("returns an error and no audit row when the payment is gone", async () => {
    mocks.findPayment.mockResolvedValue(null);
    expect(await deletePaymentAction(input)).toEqual({
      success: false,
      error: "Payment not found",
    });
    expect(mocks.deletePayment).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([]);
  });

  it("rejects a malformed id without an audit row", async () => {
    expect((await deletePaymentAction({ ...input, id: "x" })).success).toBe(
      false,
    );
    expect(mocks.deletePayment).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([]);
  });

  it("logs a failed row when the delete fails", async () => {
    mocks.deletePayment.mockRejectedValue(new Error("db"));
    expect((await deletePaymentAction(input)).success).toBe(false);
    expect(auditRows().map((r) => r.detail.outcome)).toEqual([
      "started",
      "failed",
    ]);
  });
});
