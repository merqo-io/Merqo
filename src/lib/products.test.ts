import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  eq: vi.fn(),
  inFn: vi.fn(),
  createServiceClient: vi.fn(),
}));
vi.mock("react", () => ({ cache: <T>(fn: T) => fn }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: mocks.createServiceClient,
}));

import {
  listEntitlementTargets,
  listLiveProducts,
  listPushOnlyProducts,
} from "./products";

describe("product registry reads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.eq.mockResolvedValue({ data: [{ slug: "x" }], error: null });
    mocks.inFn.mockResolvedValue({ data: [], error: null });
    mocks.createServiceClient.mockResolvedValue({
      from: () => ({
        select: () => ({ eq: mocks.eq, in: mocks.inFn }),
      }),
    });
  });

  it("keeps listLiveProducts to live rows only", async () => {
    await listLiveProducts();
    expect(mocks.eq).toHaveBeenCalledWith("status", "live");
  });

  it("reads only push_only rows for listPushOnlyProducts", async () => {
    const rows = await listPushOnlyProducts();
    expect(mocks.eq).toHaveBeenCalledWith("status", "push_only");
    expect(rows).toEqual([{ slug: "x" }]);
  });

  it("keeps live and push_only together in listEntitlementTargets", async () => {
    await listEntitlementTargets();
    expect(mocks.inFn).toHaveBeenCalledWith("status", ["live", "push_only"]);
  });

  it("throws when the read fails", async () => {
    mocks.eq.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(listPushOnlyProducts()).rejects.toThrow(
      "products read failed",
    );
  });
});
