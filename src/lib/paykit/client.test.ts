import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PaykitError,
  confirmCheckout,
  createCheckout,
  lookupCheckout,
  paykitReviewUrl,
  unclaimCheckout,
} from "./client";

const TX = "11111111-1111-4111-8111-111111111111";
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("PAYKIT_URL", "https://paykit.test/");
  vi.stubEnv("PAYKIT_KIT_SECRET", "kit-secret");
  vi.stubEnv("PAYKIT_OWNER_VENDOR_ID", "owner-1");
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("createCheckout", () => {
  it("posts the owner as seller with the kit bearer and returns the pay url", async () => {
    fetchMock.mockResolvedValue(
      json({
        type: "qr",
        transaction_id: TX,
        status: "pending",
        pay_url: "https://paykit.test/pay/x?k=t",
        payload: "p",
      }),
    );
    const res = await createCheckout({
      orderRef: "order-1",
      amountCents: 1200,
      returnUrl: "https://merqo.test/api/plan-orders/return",
      title: "Plan payment",
    });
    expect(res.pay_url).toBe("https://paykit.test/pay/x?k=t");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://paykit.test/api/v1/checkout");
    expect(init.headers.Authorization).toBe("Bearer kit-secret");
    expect(JSON.parse(init.body)).toMatchObject({
      vendor_id: "owner-1",
      order_ref: "order-1",
      amount_cents: 1200,
    });
  });

  it("throws on a paykit error status", async () => {
    fetchMock.mockResolvedValue(json({ error: "x" }, 401));
    await expect(
      createCheckout({
        orderRef: "o",
        amountCents: 1,
        returnUrl: "https://merqo.test/r",
        title: "t",
      }),
    ).rejects.toBeInstanceOf(PaykitError);
  });

  it("throws when paykit is not configured", async () => {
    vi.stubEnv("PAYKIT_KIT_SECRET", "");
    await expect(lookupCheckout("o")).rejects.toThrow("not configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("confirmCheckout", () => {
  it("posts to the confirm path with the kit bearer", async () => {
    fetchMock.mockResolvedValue(
      json({
        transaction_id: TX,
        status: "confirmed",
        amount_cents: 1500,
        order_ref: "o",
        confirmed_at: "2026-11-29T01:00:00Z",
      }),
    );
    const res = await confirmCheckout(TX);
    expect(res?.status).toBe("confirmed");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://paykit.test/api/v1/checkout/${TX}/confirm`);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer kit-secret");
  });

  it("returns null on 404", async () => {
    fetchMock.mockResolvedValue(json({ error: "Not found" }, 404));
    expect(await confirmCheckout(TX)).toBeNull();
  });

  it("throws on other failures", async () => {
    fetchMock.mockResolvedValue(json({}, 500));
    await expect(confirmCheckout(TX)).rejects.toBeInstanceOf(PaykitError);
  });
});

describe("lookupCheckout", () => {
  it("returns the status for an order", async () => {
    fetchMock.mockResolvedValue(
      json({
        transaction_id: TX,
        status: "confirmed",
        amount_cents: 1500,
        order_ref: "a b",
        confirmed_at: "2026-11-29T01:00:00Z",
      }),
    );
    const res = await lookupCheckout("a b");
    expect(res?.status).toBe("confirmed");
    expect(res?.amount_cents).toBe(1500);
    expect(res?.order_ref).toBe("a b");
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://paykit.test/api/v1/checkout?order_ref=a%20b",
    );
  });

  it("rejects an answer without the amount and reference", async () => {
    fetchMock.mockResolvedValue(
      json({ transaction_id: TX, status: "confirmed", confirmed_at: null }),
    );
    await expect(lookupCheckout("o")).rejects.toBeInstanceOf(PaykitError);
  });

  it("returns null on 404", async () => {
    fetchMock.mockResolvedValue(json({ error: "Not found" }, 404));
    expect(await lookupCheckout("o")).toBeNull();
  });

  it("throws when the network fails", async () => {
    fetchMock.mockRejectedValue(new Error("down"));
    await expect(lookupCheckout("o")).rejects.toBeInstanceOf(PaykitError);
  });
});

describe("unclaimCheckout", () => {
  it("posts to the transaction's unclaim route", async () => {
    const body = {
      transaction_id: TX,
      status: "pending",
      amount_cents: 1200,
      order_ref: "order-1",
      confirmed_at: null,
    };
    fetchMock.mockResolvedValue(json(body));
    expect(await unclaimCheckout(TX)).toEqual(body);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://paykit.test/api/v1/checkout/${TX}/unclaim`);
    expect(init.method).toBe("POST");
  });

  it("throws when PayKit has no such transaction", async () => {
    fetchMock.mockResolvedValue(json({}, 404));
    await expect(unclaimCheckout(TX)).rejects.toThrow(PaykitError);
  });
});

describe("paykitReviewUrl", () => {
  it.each([
    ["https://paykit.test/", `https://paykit.test/dashboard/confirm/${TX}`],
    ["https://paykit.test", `https://paykit.test/dashboard/confirm/${TX}`],
    ["", null],
  ])("builds from %j", (base, expected) => {
    vi.stubEnv("PAYKIT_URL", base);
    expect(paykitReviewUrl(TX)).toBe(expected);
  });
});
