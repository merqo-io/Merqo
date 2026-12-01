import { describe, expect, it } from "vitest";
import { intervalLabel } from "./order-label";

describe("intervalLabel", () => {
  it("omits the interval for an event pass", () => {
    expect(intervalLabel("event_pass", "month")).toBeNull();
    expect(intervalLabel("event_pass", "year")).toBeNull();
  });

  it("keeps monthly and yearly for kit and bundle plans", () => {
    expect(intervalLabel("qkit", "month")).toBe("monthly");
    expect(intervalLabel("all_access", "year")).toBe("yearly");
  });
});
