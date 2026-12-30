import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sendTelegramMessage = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/telegram", () => ({
  sendTelegramMessage: (...args: unknown[]) => sendTelegramMessage(...args),
}));

// Customers use RPCs because their identity uses partial unique indexes.
// Vendor links use the service-only vendor_telegram table.
type QueryResult = { data: unknown; error: unknown };
let maybeSingleQueue: QueryResult[] = [];
const claimSingle = vi
  .fn()
  .mockResolvedValue({ data: { token: "claimed" }, error: null });
const deleteEq = vi.fn(() => ({
  select: () => ({ maybeSingle: claimSingle }),
}));
const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
const vendorUpsert = vi.fn().mockResolvedValue({ data: null, error: null });
const from = vi.fn((table: string) => {
  if (table === "telegram_link_tokens") {
    return {
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve(
              maybeSingleQueue.shift() ?? { data: null, error: null },
            ),
        }),
      }),
      delete: () => ({ eq: deleteEq }),
    };
  }
  if (table === "vendor_telegram") {
    return { upsert: vendorUpsert };
  }
  throw new Error(`unexpected table: ${table}`);
});
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({ from, rpc }),
}));

import { POST } from "./route";

const SECRET = "webhook-secret-xyz";
const ORIGINAL_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET;

function makeRequest(
  body: unknown,
  headers: Record<string, string> = {
    "x-telegram-bot-api-secret-token": SECRET,
  },
): Request {
  return new Request("https://merqo.example.com/api/telegram/webhook", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
  maybeSingleQueue = [];
  rpc.mockClear();
  rpc.mockResolvedValue({ data: null, error: null });
  deleteEq.mockClear();
  claimSingle.mockReset();
  claimSingle.mockResolvedValue({ data: { token: "claimed" }, error: null });
  vendorUpsert.mockClear();
  vendorUpsert.mockResolvedValue({ data: null, error: null });
  from.mockClear();
  sendTelegramMessage.mockClear();
});

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET;
  else process.env.TELEGRAM_WEBHOOK_SECRET = ORIGINAL_SECRET;
});

describe("POST /api/telegram/webhook", () => {
  it("401s when the secret-token header is missing", async () => {
    const res = await POST(makeRequest({}, {}));
    expect(res.status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });

  it("401s when the secret-token header is wrong", async () => {
    const res = await POST(
      makeRequest({}, { "x-telegram-bot-api-secret-token": "wrong" }),
    );
    expect(res.status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });

  it("401s when TELEGRAM_WEBHOOK_SECRET is unset server-side (fails closed)", async () => {
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    const res = await POST(makeRequest({}));
    expect(res.status).toBe(401);
  });

  it("upserts the customer via RPC and deletes the token on a valid /start (kind='customer')", async () => {
    maybeSingleQueue = [
      {
        data: {
          vendor_id: "vendor-1",
          notify_ref: "qkit:order-42",
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          kind: "customer",
        },
        error: null,
      },
    ];
    const res = await POST(
      makeRequest({
        message: { text: "/start abc123", chat: { id: 999 } },
      }),
    );
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("upsert_customer_telegram", {
      p_vendor_id: "vendor-1",
      p_telegram_chat_id: 999,
      p_notify_ref: "qkit:order-42",
    });
    expect(deleteEq).toHaveBeenCalledWith("token", "abc123");
    expect(vendorUpsert).not.toHaveBeenCalled();
    const [chatId, text] = sendTelegramMessage.mock.calls[0];
    expect(chatId).toBe(999);
    expect(text).toContain("merqo is the software your vendor uses");
    expect(text).toContain(
      "https://merqo.example.com/legal/end-customer-notice",
    );
    expect(text).toMatch(/\/stop/);
  });

  it("upserts merqo.vendor_telegram (not the customer RPC) and deletes the token on a valid /start (kind='vendor')", async () => {
    maybeSingleQueue = [
      {
        data: {
          vendor_id: "vendor-9",
          notify_ref: null,
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          kind: "vendor",
        },
        error: null,
      },
    ];
    const res = await POST(
      makeRequest({
        message: { text: "/start vendor-token-1", chat: { id: 777 } },
      }),
    );
    expect(res.status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
    expect(vendorUpsert).toHaveBeenCalledWith(
      { vendor_id: "vendor-9", chat_id: 777 },
      { onConflict: "vendor_id" },
    );
    expect(deleteEq).toHaveBeenCalledWith("token", "vendor-token-1");
    expect(sendTelegramMessage).toHaveBeenCalledWith(777, expect.any(String));
  });

  function expiredToken(kind: "vendor" | "customer"): QueryResult {
    return {
      data: {
        vendor_id: "vendor-1",
        notify_ref: kind === "customer" ? "qkit:order-42" : null,
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        kind,
      },
      error: null,
    };
  }

  const startExpired = () =>
    POST(
      makeRequest({
        message: { text: "/start expired-token", chat: { id: 999 } },
      }),
    );

  it.each([
    [
      "vendor",
      "This code has expired. Go back to your profile and get a new one.",
    ],
    [
      "customer",
      "This link has expired. Go back to your order page and connect again.",
    ],
  ] as const)(
    "tells a %s their expired token expired, without claiming or linking it",
    async (kind, reply) => {
      maybeSingleQueue = [expiredToken(kind)];
      const res = await startExpired();
      expect(res.status).toBe(200);
      expect(sendTelegramMessage).toHaveBeenCalledExactlyOnceWith(999, reply);
      expect(deleteEq).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
      expect(vendorUpsert).not.toHaveBeenCalled();
    },
  );

  it("responds 200 and keeps the token out of logs when the expired reply fails to send", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    maybeSingleQueue = [expiredToken("vendor")];
    sendTelegramMessage.mockRejectedValueOnce(new Error("send failed"));
    const res = await startExpired();
    expect(res.status).toBe(200);
    expect(consoleError.mock.calls.flat().join(" ")).not.toContain(
      "expired-token",
    );
    consoleError.mockRestore();
  });

  it("stays silent and writes nothing for an unknown or already used token", async () => {
    maybeSingleQueue = [{ data: null, error: null }];
    const res = await POST(
      makeRequest({
        message: { text: "/start no-such-token", chat: { id: 999 } },
      }),
    );
    expect(res.status).toBe(200);
    expect(sendTelegramMessage).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(deleteEq).not.toHaveBeenCalled();
  });

  it("always responds 200 to a Telegram-shaped payload that isn't a /start", async () => {
    const res = await POST(
      makeRequest({ message: { text: "hello", chat: { id: 1 } } }),
    );
    expect(res.status).toBe(200);
    expect(from).not.toHaveBeenCalled();
  });

  it("responds 200 (not 500) even when the internal lookup throws", async () => {
    maybeSingleQueue = [];
    from.mockImplementationOnce(() => {
      throw new Error("db unreachable");
    });
    const res = await POST(
      makeRequest({
        message: { text: "/start abc123", chat: { id: 999 } },
      }),
    );
    expect(res.status).toBe(200);
  });

  it("replies to /privacy with links to the end-customer notice and the Privacy Policy", async () => {
    const res = await POST(
      makeRequest({ message: { text: "/privacy", chat: { id: 555 } } }),
    );
    expect(res.status).toBe(200);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    const [chatId, text] = sendTelegramMessage.mock.calls[0];
    expect(chatId).toBe(555);
    expect(text).toContain("Privacy Policy");
    expect(text).toContain(
      "https://merqo.example.com/legal/end-customer-notice",
    );
    expect(text).toContain("https://merqo.example.com/legal/privacy");
  });

  it("handles /privacy@botname (Telegram's group-chat command form) too", async () => {
    const res = await POST(
      makeRequest({
        message: { text: "/privacy@merqo_bot", chat: { id: 556 } },
      }),
    );
    expect(res.status).toBe(200);
    expect(sendTelegramMessage).toHaveBeenCalledWith(
      556,
      expect.stringContaining("/legal/privacy"),
    );
  });

  it("replies to /stop by clearing consent for that chat_id and confirming", async () => {
    const res = await POST(
      makeRequest({ message: { text: "/stop", chat: { id: 888 } } }),
    );
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("clear_customer_consent_by_telegram", {
      p_telegram_chat_id: 888,
    });
    const [chatId, text] = sendTelegramMessage.mock.calls[0];
    expect(chatId).toBe(888);
    expect(text).toMatch(/unsubscrib/i);
    expect(text).toContain(
      "The shop you bought from still has your order details. Contact them directly about your order.",
    );
  });

  it("requests retry without confirming /stop when the consent-clear RPC errors", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    const res = await POST(
      makeRequest({ message: { text: "/stop", chat: { id: 889 } } }),
    );
    expect(res.status).toBe(503);
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  it("requests retry when the /stop RPC throws", async () => {
    rpc.mockRejectedValueOnce(new Error("db unreachable"));
    const res = await POST(
      makeRequest({ message: { text: "/stop", chat: { id: 890 } } }),
    );
    expect(res.status).toBe(503);
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  it("responds 200 (not 500) on a malformed JSON body", async () => {
    const req = new Request("https://merqo.example.com/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": SECRET },
      body: "not json",
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
  });
});

it("does not link a token already claimed by another request", async () => {
  maybeSingleQueue = [
    {
      data: {
        vendor_id: "vendor-1",
        kind: "vendor",
        expires_at: new Date(Date.now() + 60000).toISOString(),
      },
      error: null,
    },
  ];
  claimSingle.mockResolvedValueOnce({ data: null, error: null });
  const response = await POST(
    makeRequest({ message: { text: "/start raced-token", chat: { id: 9 } } }),
  );
  expect(response.status).toBe(200);
  expect(vendorUpsert).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
  expect(sendTelegramMessage).not.toHaveBeenCalled();
});
