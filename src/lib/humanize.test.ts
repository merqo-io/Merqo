import { describe, expect, it } from "vitest";
import { humanizeSlug } from "./humanize";

describe("humanizeSlug", () => {
  it("replaces underscores and capitalises the first letter", () => {
    expect(humanizeSlug("paid_claimed")).toBe("Paid claimed");
  });
  it("trims and handles empty input", () => {
    expect(humanizeSlug("  no_paper ")).toBe("No paper");
    expect(humanizeSlug("")).toBe("");
  });
});
