import { describe, expect, it } from "vitest";
import { buildTrialEndReminder } from "./trial-end-reminder";

describe("buildTrialEndReminder", () => {
  const m = buildTrialEndReminder(
    "2027-01-10T20:00:00Z",
    "https://paykit.merqo.io/dashboard/plan",
  );

  it("shows the end date in Singapore time", () => {
    expect(m.text).toContain("11 January 2027");
  });

  it("states nothing is charged and links to the plan page", () => {
    expect(m.text).toContain("Nothing is charged");
    expect(m.html).toContain('href="https://paykit.merqo.io/dashboard/plan"');
  });

  it("avoids banned copy", () => {
    const all = `${m.subject}${m.text}${m.html}`;
    expect(all).not.toMatch(/—|Charging starts|for life/i);
  });
});
