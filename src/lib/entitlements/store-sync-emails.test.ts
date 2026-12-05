import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
  readAdminRows: vi.fn(),
  adminEmailsById: vi.fn(),
  range: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: mocks.createServiceClient,
}));
vi.mock("@/lib/admin-read", () => ({
  readAdminRows: mocks.readAdminRows,
  adminEmailsById: mocks.adminEmailsById,
}));

import { loadEmailsWithSyncRow } from "./store";

describe("loadEmailsWithSyncRow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order"]) q[m] = vi.fn(() => q);
    q.range = mocks.range;
    mocks.createServiceClient.mockResolvedValue({ from: () => q });
  });

  it("pages the sync table and resolves emails only for rows that grant access", async () => {
    mocks.readAdminRows.mockImplementation(
      async (_label: string, page: (from: number, to: number) => unknown) => {
        page(0, 999);
        return [
          { vendor_id: "v1", last_status: "ok", payload: { tier: "paid" } },
          { vendor_id: "v2", last_status: "ok", payload: { tier: "free" } },
          {
            vendor_id: "v3",
            last_status: "skipped",
            payload: { tier: "paid" },
          },
          { vendor_id: "v4", last_status: "failed", payload: null },
          { vendor_id: "v5", last_status: "failed", payload: { tier: "paid" } },
        ];
      },
    );
    mocks.adminEmailsById.mockResolvedValue(
      new Map([
        ["v1", "One@X.sg"],
        ["v5", null],
      ]),
    );

    const emails = await loadEmailsWithSyncRow("printkit");

    expect(mocks.range).toHaveBeenCalledWith(0, 999);
    expect(mocks.adminEmailsById).toHaveBeenCalledWith(expect.anything(), [
      "v1",
      "v5",
    ]);
    expect(emails).toEqual(["one@x.sg"]);
  });
});
