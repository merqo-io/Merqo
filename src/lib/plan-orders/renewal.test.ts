import { describe, expect, it } from "vitest";
import { quotePlanChange } from "@/lib/entitlements/lifecycle";
import type { SubscriptionRow } from "@/lib/entitlements/store";
import { renewalStart, renewalState } from "./renewal";

const NOW = new Date("2026-12-24T00:00:00.000Z");

const sub = (over: Partial<SubscriptionRow> = {}) =>
  ({
    planSlug: "qkit",
    status: "active",
    source: "admin_manual",
    currentPeriodEnd: "2026-12-31T00:00:00.000Z",
    scheduledPlanSlug: null,
    ...over,
  }) as SubscriptionRow;

const kind = (over: Partial<SubscriptionRow>) =>
  renewalState([sub(over)], "qkit", NOW.getTime()).kind;

describe("renewalState", () => {
  it("opens exactly 7 days before the end", () => {
    expect(kind({})).toBe("due");
    expect(kind({ currentPeriodEnd: "2026-12-31T00:00:01.000Z" })).toBe(
      "early",
    );
  });

  it("gives grace only to a plan collected by hand", () => {
    const currentPeriodEnd = "2026-12-20T00:00:00.000Z";
    expect(kind({ currentPeriodEnd })).toBe("grace");
    expect(kind({ currentPeriodEnd, source: "card" })).toBe("ended");
  });

  it("is a first purchase without an active row for the plan", () => {
    expect(kind({ status: "canceled" })).toBe("none");
    expect(kind({ planSlug: "all_access" })).toBe("none");
  });
});

describe("renewalStart", () => {
  it("keeps paid days and restarts once expired", () => {
    expect(renewalStart([sub()], "qkit", NOW).toISOString()).toBe(
      "2026-12-31T00:00:00.000Z",
    );
    const lapsed = sub({ currentPeriodEnd: "2026-11-01T00:00:00.000Z" });
    expect(renewalStart([lapsed], "qkit", NOW)).toBe(NOW);
    expect(renewalStart([], "qkit", NOW)).toBe(NOW);
  });
});

describe("upgrade quote after an early renewal", () => {
  it("caps at one full price difference while the period is in the future", () => {
    expect(
      quotePlanChange({
        interval: "month",
        lockedPriceCents: 1990,
        currentPeriodStart: "2026-12-31T00:00:00.000Z",
        currentPeriodEnd: "2027-01-31T00:00:00.000Z",
        newMonthlyCents: 4990,
        nowMs: NOW.getTime(),
      }),
    ).toMatchObject({ kind: "upgrade", owedCents: 3000 });
  });
});
