import { describe, expect, it } from "vitest";
import { buildTrialEndReminder } from "./trial-end-reminder";

describe("buildTrialEndReminder", () => {
  const m = buildTrialEndReminder(
    "2027-01-10T20:00:00Z",
    "https://paykit.merqo.io/dashboard/plan",
    Date.parse("2027-01-08T02:00:00Z"),
  );

  it("shows the end date in Singapore time", () => {
    expect(m.text).toContain("11 January 2027");
  });

  it("states nothing is charged and links to the plan page", () => {
    expect(m.text).toContain("Nothing is charged");
    expect(m.html).toContain('href="https://paykit.merqo.io/dashboard/plan"');
  });

  it("derives the day count from the end date", () => {
    expect(m.subject).toBe("Your Merqo Pro trial ends in 3 days");
    const soon = buildTrialEndReminder(
      "2027-01-10T20:00:00Z",
      "https://x.test",
      Date.parse("2027-01-10T02:00:00Z"),
    );
    expect(soon.subject).toBe("Your Merqo Pro trial ends tomorrow");
  });

  it("avoids banned copy", () => {
    const all = `${m.subject}${m.text}${m.html}`;
    expect(all).not.toMatch(/—|Charging starts|for life/i);
  });
});
