import { describe, expect, it } from "vitest";
import { founderPricingFor } from "./founder-pricing";

const pro = { slug: "qkit", founderMonthlyCents: 1490 };
const sub = (over = {}) => ({
  status: "active",
  founder: false,
  planSlug: "qkit",
  ...over,
});

describe("founderPricingFor", () => {
  it("claims a new spot while the offer is open and the vendor is no founder", () => {
    expect(founderPricingFor(pro, true, [])).toBe("new");
    expect(founderPricingFor(pro, true, [sub()])).toBe("new");
  });

  it("is off when the offer is closed or full", () => {
    expect(founderPricingFor(pro, false, [])).toBeNull();
  });

  it("is off for plans without a founder price or outside the founder plans", () => {
    expect(founderPricingFor({ slug: "qkit" }, true, [])).toBeNull();
    expect(
      founderPricingFor(
        { slug: "loopkit", founderMonthlyCents: 1490 },
        true,
        [],
      ),
    ).toBeNull();
  });

  it("renews a founder's own active plan even when the offer is closed", () => {
    expect(founderPricingFor(pro, false, [sub({ founder: true })])).toBe(
      "renewal",
    );
  });

  it("does not give a second spot to a vendor who was a founder on another plan or lapsed", () => {
    expect(
      founderPricingFor(pro, true, [
        sub({ founder: true, status: "canceled" }),
      ]),
    ).toBeNull();
    expect(
      founderPricingFor(pro, true, [
        sub({ founder: true, planSlug: "all_access" }),
      ]),
    ).toBeNull();
  });
});
