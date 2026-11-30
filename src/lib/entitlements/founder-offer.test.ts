import { describe, it, expect, vi, beforeEach } from "vitest";

const { opensMock, countMock } = vi.hoisted(() => ({
  opensMock: vi.fn(),
  countMock: vi.fn(),
}));
vi.mock("./billing-config", () => ({ getBillingOpensAt: opensMock }));
vi.mock("./store", () => ({ FOUNDER_CAP: 20, countFounders: countMock }));

import { loadFounderOffer } from "./founder-offer";

const OPENS = "2027-01-01T00:00:00+08:00";
const OPENS_MS = Date.parse(OPENS);
const DAY = 86_400_000;

beforeEach(() => {
  opensMock.mockReset();
  countMock.mockReset();
});

describe("loadFounderOffer", () => {
  it("is open with no close date before an open date is set", async () => {
    opensMock.mockResolvedValue(null);
    countMock.mockResolvedValue(1);
    const o = await loadFounderOffer(Date.now());
    expect(o).toMatchObject({ cap: 20, spotsLeft: 19, open: true });
    expect(o.closesAt).toBeNull();
  });

  it("is open before billing opens", async () => {
    opensMock.mockResolvedValue(OPENS);
    countMock.mockResolvedValue(5);
    const o = await loadFounderOffer(OPENS_MS - DAY);
    expect(o).toMatchObject({ spotsLeft: 15, open: true, closedByDate: false });
    expect(o.closesAt?.getTime()).toBe(OPENS_MS + 60 * DAY);
  });

  it("is closed once the cap is reached", async () => {
    opensMock.mockResolvedValue(OPENS);
    countMock.mockResolvedValue(20);
    const o = await loadFounderOffer(OPENS_MS);
    expect(o).toMatchObject({ spotsLeft: 0, open: false, closedByDate: false });
  });

  it("is closed by date with spots remaining", async () => {
    opensMock.mockResolvedValue(OPENS);
    countMock.mockResolvedValue(3);
    const o = await loadFounderOffer(OPENS_MS + 61 * DAY);
    expect(o).toMatchObject({ spotsLeft: 0, open: false, closedByDate: true });
  });

  it("propagates a lookup failure", async () => {
    opensMock.mockResolvedValue(OPENS);
    countMock.mockRejectedValue(new Error("db"));
    await expect(loadFounderOffer(OPENS_MS)).rejects.toThrow("db");
  });
});
