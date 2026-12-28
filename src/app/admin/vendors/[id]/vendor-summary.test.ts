import { describe, expect, it } from "vitest";
import type { VendorActivityResult } from "@/lib/vendor-activity-client";
import { headerStatus, vendorAttention, vendorFacts } from "./vendor-summary";

const kit = (status: string): VendorActivityResult =>
  ({
    ok: true,
    slug: "qkit",
    data: { active: true, status, metrics: [], lastActivityAt: null },
  }) as unknown as VendorActivityResult;
const unread: VendorActivityResult = { ok: false, slug: "loopkit" };

describe("headerStatus", () => {
  it("takes the most urgent status any kit reports", () => {
    expect(headerStatus([kit("healthy"), kit("stuck"), kit("quiet")])).toBe(
      "stuck",
    );
  });

  it("claims nothing calm while a kit is unread", () => {
    expect(headerStatus([kit("healthy"), unread])).toBeNull();
    expect(headerStatus([kit("attention"), unread])).toBe("attention");
  });

  it("has no status when no kit reports one", () => {
    expect(headerStatus([])).toBeNull();
  });
});

describe("vendorFacts", () => {
  it("says what is absent in plain words", () => {
    const facts = vendorFacts({
      kits: [],
      subscriptions: [],
      eventPasses: [],
      trial: null,
      founderNumber: null,
      activity: [unread],
      nowMs: 0,
    });

    expect(facts.map((f) => f.value)).toEqual([
      0,
      "Free",
      "None",
      "Not started",
      "No",
      "-",
    ]);
  });
});

describe("vendorFacts for a vendor with history", () => {
  const nowMs = Date.parse("2026-11-15T00:00:00Z");
  const sub = (planSlug: string, currentPeriodEnd: string) => ({
    planSlug,
    status: "active",
    source: "online",
    cancelAtPeriodEnd: false,
    currentPeriodEnd,
    pauses: [],
  });
  const trial = (status: string, endsAt: string) => ({ status, endsAt });
  const facts = (row: ReturnType<typeof trial>) =>
    Object.fromEntries(
      vendorFacts({
        kits: [
          { slug: "qkit", name: "QKit", status: "active" },
          { slug: "loopkit", name: "LoopKit", status: "waitlist" },
        ],
        subscriptions: [
          sub("qkit", "2026-12-01T00:00:00Z"),
          sub("loopkit", "2020-01-01T00:00:00Z"),
        ],
        eventPasses: [
          { status: "active", endsAt: "2026-11-01T00:00:00Z" },
          { status: "active", endsAt: "2026-11-20T04:00:00Z" },
        ],
        trial: row,
        founderNumber: 7,
        activity: ["2026-11-01T04:00:00Z", "2026-11-10T04:00:00Z"].map(
          (lastActivityAt) => ({
            ok: true,
            slug: "qkit",
            data: { active: true, lastActivityAt },
          }),
        ),
        nowMs,
      } as unknown as Parameters<typeof vendorFacts>[0]).map((f) => [
        f.label,
        f.value,
      ]),
    );

  it("leaves out what has ended and takes the latest activity", () => {
    expect(facts(trial("active", "2026-11-17T00:00:00Z"))).toEqual({
      "Active kits": 1,
      Plan: "Pro",
      "Event pass": "Until 20 Nov 2026",
      "Free trial": "2 days left",
      Founder: "#07",
      "Last activity": "10 Nov 2026",
    });
  });

  it.each([
    ["blocked", "2026-11-17T00:00:00Z", "Blocked"],
    ["active", "2026-11-05T00:00:00Z", "Ended"],
  ])("names a %s trial ending %s", (status, endsAt, words) => {
    expect(facts(trial(status, endsAt))["Free trial"]).toBe(words);
  });
});

describe("vendorAttention", () => {
  it("names each kit whose activity could not be read", () => {
    const items = vendorAttention({
      kits: [],
      activity: [unread],
      syncRows: [],
      trial: null,
      request: null,
    });

    expect(items.map((i) => i.title)).toEqual([
      "Couldn't load LoopKit activity",
    ]);
  });

  it("lists failed pushes, kits needing setup and kit warnings", () => {
    const items = vendorAttention({
      kits: [{ slug: "paykit", name: "PayKit", status: "needs_setup" }],
      activity: [kit("attention"), kit("healthy")],
      syncRows: [
        {
          kitSlug: "qkit",
          lastStatus: "failed",
          lastErrorKind: "network",
          lastHttpStatus: null,
        },
      ] as Parameters<typeof vendorAttention>[0]["syncRows"],
      trial: null,
      request: null,
    });

    expect(items.map((i) => i.title)).toEqual([
      "QKit needs attention",
      "Plan push to QKit failed",
      "PayKit needs setup",
    ]);
  });
});
