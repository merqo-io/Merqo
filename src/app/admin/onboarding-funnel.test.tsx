import { describe, expect, it } from "vitest";
import { onboardingShortcuts } from "./onboarding-funnel";

// Granted and using outnumber waitlisted, which OnboardingCounts allows.
const counts = { waitlisted: 1, needsSetup: 0, granted: 2, using: 5 };

describe("onboardingShortcuts", () => {
  it("gives each stage's raw count with no stage-to-stage percentage", () => {
    const group = onboardingShortcuts(counts, {
      grants: true,
      using: true,
    });
    expect(group.items.map((i) => [i.label, i.value])).toEqual([
      ["Waitlisted", 1],
      ["Granted", 2],
      ["Using", 5],
    ]);
    expect(JSON.stringify(group)).not.toContain("%");
  });

  it("says unavailable for counts whose source failed", () => {
    const group = onboardingShortcuts(counts, { grants: false, using: false });
    expect(group.items.map((i) => i.value)).toEqual([
      "Unavailable",
      "Unavailable",
      "Unavailable",
    ]);
  });
});
