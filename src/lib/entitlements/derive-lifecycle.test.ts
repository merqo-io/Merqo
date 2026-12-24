import { describe, expect, it } from "vitest";
import type { Plan } from "@/lib/pricing/catalog";
import { deriveEntitlements, type SubscriptionInput } from "./derive";

const NOW = new Date("2026-11-10T00:00:00.000Z");
const FUTURE = "2027-03-01T00:00:00.000Z";
const TRIAL_END = "2026-11-25T00:00:00.000Z";
const ALL = ["qkit", "printkit", "loopkit", "paykit", "stockkit"];
const DAY = 86_400_000;

const CATALOG: Plan[] = [
  {
    slug: "free",
    kind: "free",
    monthlyCents: 0,
    includedKits: ["qkit"],
    active: true,
    eventPass: null,
  },
  {
    slug: "qkit",
    kind: "kit",
    monthlyCents: 1990,
    includedKits: ["qkit", "printkit", "paykit"],
    active: true,
    eventPass: null,
  },
  {
    slug: "all_access",
    kind: "bundle",
    monthlyCents: 0,
    includedKits: ALL,
    active: false,
    eventPass: null,
  },
];

function sub(extra: Partial<SubscriptionInput> = {}): SubscriptionInput {
  return {
    planSlug: "qkit",
    status: "active",
    currentPeriodEnd: FUTURE,
    includedKits: ["qkit", "printkit", "paykit"],
    founder: false,
    founderUntil: null,
    source: "admin_manual",
    ...extra,
  };
}

function lapsed(daysAgo: number, extra: Partial<SubscriptionInput> = {}) {
  return sub({
    currentPeriodEnd: new Date(NOW.getTime() - daysAgo * DAY).toISOString(),
    ...extra,
  });
}

function run(
  subscriptions: SubscriptionInput[],
  trial: { status: string; endsAt: string } | null = null,
) {
  return deriveEntitlements({
    subscriptions,
    eventPasses: [],
    trial,
    catalog: CATALOG,
    liveKits: ALL,
    now: NOW,
  });
}

describe("deriveEntitlements grace and pauses", () => {
  it("keeps the plan through the week after the period ends", () => {
    expect(run([lapsed(0)]).qkit.tier).toBe("qkit");
    expect(run([lapsed(7)]).qkit.tier).toBe("qkit");
  });

  it("drops the plan on day 8 and for sources that renew themselves", () => {
    expect(run([lapsed(8)]).qkit.tier).toBe("free");
    expect(run([lapsed(1, { source: "stripe" })]).qkit.tier).toBe("free");
  });

  it("grants nothing during a pause and falls back to the trial", () => {
    const paused = sub({
      pauses: [{ startsOn: "2026-11-05", endsOn: "2026-11-15" }],
    });
    expect(run([paused]).qkit.tier).toBe("free");
    expect(
      run([paused], { status: "active", endsAt: TRIAL_END }).qkit.tier,
    ).toBe("qkit");
  });

  it("resumes once the pause is over", () => {
    const done = sub({
      pauses: [{ startsOn: "2026-11-01", endsOn: "2026-11-05" }],
    });
    expect(run([done]).qkit.tier).toBe("qkit");
  });

  it("turns founder benefits off while paused", () => {
    const founder = { founder: true, founderUntil: FUTURE };
    const paused = sub({
      ...founder,
      pauses: [{ startsOn: "2026-11-05", endsOn: "2026-11-15" }],
    });
    expect(run([paused]).printkit.tier).toBe("free");
  });
});

describe("deriveEntitlements cancel at period end", () => {
  it("keeps the grant until the period end and pushes that as valid_until", () => {
    const out = run([sub({ cancelAtPeriodEnd: true })]);
    expect(out.qkit.tier).toBe("qkit");
    expect(out.qkit.valid_until).toBe(FUTURE);
  });

  it("drops to free the moment the period ends, with no admin_manual grace", () => {
    expect(run([lapsed(0, { cancelAtPeriodEnd: true })]).qkit.tier).toBe(
      "free",
    );
    expect(run([lapsed(1, { cancelAtPeriodEnd: true })]).qkit.tier).toBe(
      "free",
    );
  });

  it("grants nothing while paused", () => {
    const out = run([
      sub({
        cancelAtPeriodEnd: true,
        pauses: [{ startsOn: "2026-11-05", endsOn: "2026-11-15" }],
      }),
    ]);
    expect(out.qkit.tier).toBe("free");
  });

  it("an immediately ended (refunded) subscription grants nothing", () => {
    expect(run([sub({ status: "canceled" })]).qkit.tier).toBe("free");
  });
});

describe("deriveEntitlements valid_until and the grace week", () => {
  const graceEnd = new Date(Date.parse(FUTURE) + 7 * DAY).toISOString();

  it("includes the week from the start for a hand-collected plan", () => {
    const out = run([sub()]);
    expect(out.qkit.valid_until).toBe(graceEnd);
    expect(out.printkit.valid_until).toBe(graceEnd);
    expect(out.paykit.valid_until).toBe(graceEnd);
  });

  it("does not move again once the plan is in grace", () => {
    const end = new Date(NOW.getTime() - 3 * DAY).toISOString();
    expect(run([lapsed(3)]).qkit.valid_until).toBe(
      new Date(Date.parse(end) + 7 * DAY).toISOString(),
    );
  });

  it.each([
    ["a plan set to cancel", { cancelAtPeriodEnd: true }],
    ["a card plan", { source: "stripe" }],
  ])("ends at the period end for %s", (_name, extra) => {
    expect(run([sub(extra)]).qkit.valid_until).toBe(FUTURE);
  });

  it("ends a trial on its own end date", () => {
    const out = run([], { status: "active", endsAt: TRIAL_END });
    expect(out.qkit.valid_until).toBe(TRIAL_END);
  });

  it("leaves event pass times alone", () => {
    const pass = {
      status: "active",
      startsAt: "2026-11-09T00:00:00.000Z",
      endsAt: "2026-11-12T00:00:00.000Z",
    };
    const out = deriveEntitlements({
      subscriptions: [sub()],
      eventPasses: [pass],
      catalog: [
        ...CATALOG,
        {
          slug: "event",
          kind: "event_pass",
          monthlyCents: 0,
          includedKits: ["qkit"],
          active: true,
          eventPass: null,
        },
      ],
      liveKits: ALL,
      now: NOW,
    });
    expect(out.qkit.event_pass).toEqual({
      starts_at: pass.startsAt,
      ends_at: pass.endsAt,
    });
  });

  it("gives founder benefits the same grace-inclusive end", () => {
    const out = run([
      sub({ founder: true, founderUntil: "2028-01-01T00:00:00.000Z" }),
    ]);
    expect(out.loopkit.valid_until).toBe(graceEnd);
  });

  it("still caps founder benefits at founder_until", () => {
    const founderUntil = "2027-03-03T00:00:00.000Z";
    const out = run([sub({ founder: true, founderUntil })]);
    expect(out.loopkit.valid_until).toBe(founderUntil);
    expect(out.qkit.valid_until).toBe(graceEnd);
  });
});
