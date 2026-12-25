import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  calls: [] as unknown[][],
  result: { data: [] as unknown, error: null as unknown },
}));

vi.mock("@/lib/supabase/server", () => {
  const query = new Proxy(
    {},
    {
      get: (_target, name: string) =>
        name === "then"
          ? (resolve: (v: unknown) => void) => resolve(m.result)
          : (...args: unknown[]) => {
              m.calls.push([name, ...args]);
              return query;
            },
    },
  );
  return {
    createServiceClient: async () => ({ rpc: m.rpc, from: () => query }),
  };
});

import {
  claimRenewalReminder,
  loadRenewalsDue,
  releaseRenewalReminder,
} from "./renewal-reminder-store";

const END = "2027-01-10T07:00:00.123456+00:00";

beforeEach(() => {
  vi.clearAllMocks();
  m.calls.length = 0;
  m.result = { data: [], error: null };
});

describe("loadRenewalsDue", () => {
  it("maps the function's rows", async () => {
    m.rpc.mockResolvedValue({
      data: [
        {
          subscription_id: "s1",
          vendor_id: "v1",
          plan_slug: "qkit",
          period_end: END,
          email: "a@b.sg",
        },
      ],
      error: null,
    });
    expect(await loadRenewalsDue(new Date(), new Date())).toEqual([
      {
        subscriptionId: "s1",
        vendorId: "v1",
        planSlug: "qkit",
        periodEnd: END,
        email: "a@b.sg",
      },
    ]);
  });

  it.each(["PGRST202", "42883", "42703", "PGRST204"])(
    "returns null while the migration is missing (%s)",
    async (code) => {
      m.rpc.mockResolvedValue({ data: null, error: { code, message: "no" } });
      expect(await loadRenewalsDue(new Date(), new Date())).toBeNull();
    },
  );

  it("throws on any other error", async () => {
    m.rpc.mockResolvedValue({
      data: null,
      error: { code: "57014", message: "timeout" },
    });
    await expect(loadRenewalsDue(new Date(), new Date())).rejects.toThrow(
      "timeout",
    );
  });
});

const filters = [
  ["update", { renewal_reminded_period_end: END }],
  ["eq", "id", "s1"],
  ["eq", "status", "active"],
  ["eq", "cancel_at_period_end", false],
  ["eq", "current_period_end", END],
];

describe("claimRenewalReminder", () => {
  it("claims a never reminded subscription in one write", async () => {
    m.result = { data: [{ id: "s1" }], error: null };
    expect(await claimRenewalReminder("s1", END)).toBe(true);
    expect(m.calls).toEqual([
      ...filters,
      ["is", "renewal_reminded_period_end", null],
      ["select", "id"],
    ]);
  });

  it("then tries one reminded for another end, with the same filters", async () => {
    expect(await claimRenewalReminder("s1", END)).toBe(false);
    expect(m.calls).toEqual([
      ...filters,
      ["is", "renewal_reminded_period_end", null],
      ["select", "id"],
      ...filters,
      ["neq", "renewal_reminded_period_end", END],
      ["select", "id"],
    ]);
    expect(m.calls.map(([name]) => name)).not.toContain("or");
  });

  it("throws when a write fails", async () => {
    m.result = { data: null, error: { message: "timeout" } };
    await expect(claimRenewalReminder("s1", END)).rejects.toThrow("timeout");
  });
});

describe("releaseRenewalReminder", () => {
  it("clears only its own claim", async () => {
    await releaseRenewalReminder("s1", END);
    expect(m.calls).toEqual([
      ["update", { renewal_reminded_period_end: null }],
      ["eq", "id", "s1"],
      ["eq", "renewal_reminded_period_end", END],
    ]);
  });
});
