import { describe, expect, it } from "vitest";
import { formatDay } from "./format-day";

describe("formatDay", () => {
  it("formats a day key", () => {
    expect(formatDay("2026-11-04")).toBe("4 Nov 2026");
  });

  it("formats a timestamp in Singapore time", () => {
    expect(formatDay("2026-11-30T17:00:00Z")).toBe("1 Dec 2026");
  });
});
