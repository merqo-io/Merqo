import { describe, it, expect, vi, beforeEach } from "vitest";

const customerNotifySecretOk = vi.fn();
vi.mock("@/lib/customer-notify-auth", () => ({
  customerNotifySecretOk: (...args: unknown[]) =>
    customerNotifySecretOk(...args),
}));

const sendTelegramMessage = vi.fn().mockResolvedValue(true);
vi.mock("@/lib/telegram", () => ({
  sendTelegramMessage: (...args: unknown[]) => sendTelegramMessage(...args),
}));

import { POST } from "./route";

function makeRequest(body: unknown): Request {
  return new Request("https://merqo.example.com/api/merqo/notify-founder", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const support = {
  kind: "support",
  kit_slug: "qkit",
  category: "bug",
  body: "It broke",
};

beforeEach(() => {
  customerNotifySecretOk.mockReturnValue(true);
  sendTelegramMessage.mockClear();
  vi.stubEnv("MERQO_FOUNDER_TELEGRAM_CHAT_ID", "12345");
});

describe("POST /api/merqo/notify-founder", () => {
  it("401s without a valid bearer", async () => {
    customerNotifySecretOk.mockReturnValue(false);
    const res = await POST(makeRequest(support));
    expect(res.status).toBe(401);
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  it("400s on malformed JSON", async () => {
    const res = await POST(
      new Request("https://merqo.example.com/api/merqo/notify-founder", {
        method: "POST",
        body: "{nope",
      }),
    );
    expect(res.status).toBe(400);
  });

  it.each([
    ["unknown kind", { kind: "other", kit_slug: "qkit" }],
    ["support without body", { ...support, body: undefined }],
    [
      "feedback nps out of range",
      { kind: "feedback", kit_slug: "qkit", nps: 11 },
    ],
    [
      "feedback nps non-integer",
      { kind: "feedback", kit_slug: "qkit", nps: 7.5 },
    ],
    ["oversized body", { ...support, body: "x".repeat(3001) }],
  ])("400s on invalid body: %s", async (_name, body) => {
    const res = await POST(makeRequest(body));
    expect(res.status).toBe(400);
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  it("sends a support alert to the env founder chat", async () => {
    const res = await POST(makeRequest(support));
    expect(res.status).toBe(200);
    expect(sendTelegramMessage).toHaveBeenCalledWith(
      12345,
      'New help request (qkit), category "bug":\nIt broke',
    );
  });

  it("sends a feedback alert, with and without a message", async () => {
    await POST(
      makeRequest({
        kind: "feedback",
        kit_slug: "loopkit",
        nps: 9,
        message: "nice",
      }),
    );
    expect(sendTelegramMessage).toHaveBeenLastCalledWith(
      12345,
      "New feedback on loopkit, NPS 9:\nnice",
    );
    await POST(makeRequest({ kind: "feedback", kit_slug: "loopkit", nps: 3 }));
    expect(sendTelegramMessage).toHaveBeenLastCalledWith(
      12345,
      "New feedback on loopkit, NPS 3",
    );
  });

  it("ignores a caller-supplied chat id", async () => {
    await POST(makeRequest({ ...support, chat_id: 999 }));
    expect(sendTelegramMessage.mock.calls[0][0]).toBe(12345);
  });

  it("still 200s when the founder chat id is unset", async () => {
    vi.stubEnv("MERQO_FOUNDER_TELEGRAM_CHAT_ID", "");
    const res = await POST(makeRequest(support));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, sent: false });
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });
});
