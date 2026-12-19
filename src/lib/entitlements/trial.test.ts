import { describe, expect, it } from "vitest";
import {
  isTrialLive,
  normalizeEmail,
  normalizePaynowMobile,
  normalizePaynowUen,
  trialDaysLeft,
  TRIAL_DAYS,
} from "./trial";

describe("normalizeEmail", () => {
  it("keeps the address when stripping would empty the local part", () => {
    expect(normalizeEmail("+Tag@Example.com")).toBe("+tag@example.com");
    expect(normalizeEmail("...@gmail.com")).toBe("...@gmail.com");
  });

  it("lowercases and trims", () => {
    expect(normalizeEmail("  Vendor@Example.COM ")).toBe("vendor@example.com");
  });

  it("drops dots and +tags for gmail", () => {
    expect(normalizeEmail("J.Doe+stall@gmail.com")).toBe("jdoe@gmail.com");
    expect(normalizeEmail("j.o.e@googlemail.com")).toBe("joe@googlemail.com");
  });

  it("drops only the +tag elsewhere", () => {
    expect(normalizeEmail("a.b+x@example.com")).toBe("a.b@example.com");
  });

  it("leaves a value with no local part alone", () => {
    expect(normalizeEmail("nope")).toBe("nope");
  });
});

describe("trial state", () => {
  const now = Date.parse("2026-11-10T00:00:00.000Z");

  it("is live while active or overridden and unexpired", () => {
    const endsAt = "2026-11-20T00:00:00.000Z";
    expect(isTrialLive({ status: "active", endsAt }, now)).toBe(true);
    expect(isTrialLive({ status: "overridden", endsAt }, now)).toBe(true);
    expect(isTrialLive({ status: "blocked", endsAt }, now)).toBe(false);
    expect(isTrialLive({ status: "ended", endsAt }, now)).toBe(false);
  });

  it("expires on read", () => {
    expect(
      isTrialLive(
        { status: "active", endsAt: "2026-11-10T00:00:00.000Z" },
        now,
      ),
    ).toBe(false);
  });

  it("rounds days left up", () => {
    expect(
      trialDaysLeft(
        { status: "active", endsAt: "2026-11-12T06:00:00.000Z" },
        now,
      ),
    ).toBe(3);
    expect(
      trialDaysLeft(
        { status: "blocked", endsAt: "2026-11-12T00:00:00.000Z" },
        now,
      ),
    ).toBe(0);
  });

  it("lasts 30 days", () => {
    expect(TRIAL_DAYS).toBe(30);
  });
});

describe("normalizePaynowUen", () => {
  it("trims, strips spaces and uppercases", () => {
    expect(normalizePaynowUen("  2019 1234 5a ")).toBe("201912345A");
  });
  it("returns null for a blank value", () => {
    expect(normalizePaynowUen("   ")).toBeNull();
  });
});

describe("normalizePaynowMobile", () => {
  it("keeps an 8-digit number", () => {
    expect(normalizePaynowMobile("9123 4567")).toBe("91234567");
  });
  it("drops a leading 65 on 10 digits", () => {
    expect(normalizePaynowMobile("+65 9123 4567")).toBe("91234567");
  });
  it("rejects anything that is not 8 digits", () => {
    expect(normalizePaynowMobile("12345")).toBeNull();
    expect(normalizePaynowMobile("")).toBeNull();
    expect(normalizePaynowMobile("123456789012")).toBeNull();
  });
});
