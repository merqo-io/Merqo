import { describe, expect, it } from "vitest";
import { intervalLabel, orderSummary } from "./order-label";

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

describe("orderSummary", () => {
  it("names the plan, vendor and amount", () => {
    expect(orderSummary("pro", "year", "a@example.com", 1200)).toBe(
      "Pro (yearly) for a@example.com, S$12.00",
    );
  });

  it("gives an Event Pass no billing interval", () => {
    expect(orderSummary("event_pass", "month", "a@example.com", 500)).toBe(
      "Event Pass for a@example.com, S$5.00",
    );
  });
});
