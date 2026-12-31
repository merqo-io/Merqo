import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: vi.fn().mockResolvedValue({
    auth: { getUser: () => getUser() },
  }),
  createServiceClient: vi.fn(async () => ({ from })),
}));

const generateLinkToken = vi.fn().mockReturnValue("generated-token-abc");
const sendTelegramMessage = vi.fn();
vi.mock("@/lib/telegram", () => ({
  generateLinkToken: () => generateLinkToken(),
  sendTelegramMessage: (...a: unknown[]) => sendTelegramMessage(...a),
}));

const rateLimitVerdict = vi.fn();
vi.mock("@/lib/rate-limit", () => ({
  rateLimitVerdict: (opts: unknown) => rateLimitVerdict(opts),
}));

const qrSvg = vi.fn().mockResolvedValue("<svg data-testid='qr' />");
vi.mock("@merqo/ui", () => ({
  qrSvg: (text: string) => qrSvg(text),
}));

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...a: unknown[]) => revalidatePath(...a),
}));

const insert = vi.fn().mockResolvedValue({ data: null, error: null });
const deleteEq = vi.fn().mockResolvedValue({ data: null, error: null });
const maybeSingle = vi.fn();
const selectEq = vi.fn(() => ({ maybeSingle }));
const from = vi.fn((table: string) => {
  if (table === "telegram_link_tokens") return { insert };
  if (table === "vendor_telegram")
    return {
      delete: () => ({ eq: deleteEq }),
      select: () => ({ eq: selectEq }),
    };
  throw new Error(`unexpected table: ${table}`);
});

import {
  mintVendorTelegramConnectToken,
  disconnectVendorTelegram,
  sendVendorTelegramTest,
} from "./vendor-telegram-actions";

const ORIGINAL_BOT_USERNAME = process.env.TELEGRAM_BOT_USERNAME;

beforeEach(() => {
  process.env.TELEGRAM_BOT_USERNAME = "MerqoNotifyBot";
  getUser.mockResolvedValue({ data: { user: { id: "vendor-1" } } });
  generateLinkToken.mockReturnValue("generated-token-abc");
  qrSvg.mockClear();
  qrSvg.mockResolvedValue("<svg data-testid='qr' />");
  insert.mockClear();
  insert.mockResolvedValue({ data: null, error: null });
  deleteEq.mockClear();
  deleteEq.mockResolvedValue({ data: null, error: null });
  from.mockClear();
  revalidatePath.mockClear();
  selectEq.mockClear();
  maybeSingle.mockReset();
  maybeSingle.mockResolvedValue({ data: { chat_id: 42 }, error: null });
  sendTelegramMessage.mockReset();
  sendTelegramMessage.mockResolvedValue(true);
  rateLimitVerdict.mockReset();
  rateLimitVerdict.mockResolvedValue("ok");
});

afterEach(() => {
  if (ORIGINAL_BOT_USERNAME === undefined)
    delete process.env.TELEGRAM_BOT_USERNAME;
  else process.env.TELEGRAM_BOT_USERNAME = ORIGINAL_BOT_USERNAME;
});

describe("mintVendorTelegramConnectToken", () => {
  it("fails when not signed in", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const result = await mintVendorTelegramConnectToken();
    expect(result).toEqual({ success: false, error: "Not signed in" });
    expect(insert).not.toHaveBeenCalled();
  });

  it("fails when TELEGRAM_BOT_USERNAME isn't configured", async () => {
    delete process.env.TELEGRAM_BOT_USERNAME;
    const result = await mintVendorTelegramConnectToken();
    expect(result.success).toBe(false);
    expect(insert).not.toHaveBeenCalled();
  });

  it("mints a kind='vendor' token and returns the deep link + QR markup", async () => {
    const result = await mintVendorTelegramConnectToken();
    expect(result).toEqual({
      success: true,
      deepLink: "https://t.me/MerqoNotifyBot?start=generated-token-abc",
      qrSvgMarkup: "<svg data-testid='qr' />",
    });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0][0]).toMatchObject({
      token: "generated-token-abc",
      vendor_id: "vendor-1",
      kit_slug: "merqo",
      kind: "vendor",
    });
    expect(qrSvg).toHaveBeenCalledWith(
      "https://t.me/MerqoNotifyBot?start=generated-token-abc",
    );
  });

  it("fails when the insert errors", async () => {
    insert.mockResolvedValue({ data: null, error: { message: "db down" } });
    const result = await mintVendorTelegramConnectToken();
    expect(result.success).toBe(false);
  });
});

describe("disconnectVendorTelegram", () => {
  it("fails when not signed in", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const result = await disconnectVendorTelegram();
    expect(result).toEqual({ success: false, error: "Not signed in" });
    expect(deleteEq).not.toHaveBeenCalled();
  });

  it("deletes the caller's own vendor_telegram row and revalidates the profile page", async () => {
    const result = await disconnectVendorTelegram();
    expect(result).toEqual({ success: true });
    expect(deleteEq).toHaveBeenCalledWith("vendor_id", "vendor-1");
    expect(revalidatePath).toHaveBeenCalledWith("/profile");
  });

  it("fails when the delete errors", async () => {
    deleteEq.mockResolvedValue({ data: null, error: { message: "db down" } });
    const result = await disconnectVendorTelegram();
    expect(result.success).toBe(false);
  });
});

it("does not issue service writes after returned auth errors", async () => {
  getUser.mockResolvedValue({
    data: { user: { id: "stale" } },
    error: { message: "expired" },
  });
  expect((await mintVendorTelegramConnectToken()).success).toBe(false);
  expect((await disconnectVendorTelegram()).success).toBe(false);
  expect(from).not.toHaveBeenCalled();
});

describe("sendVendorTelegramTest", () => {
  it("refuses a caller who is not signed in", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await sendVendorTelegramTest()).toEqual({
      success: false,
      error: "Not signed in",
    });
    expect(from).not.toHaveBeenCalled();
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  it.each([
    ["limited", "Too many test messages. Try again in an hour."],
    ["error", "Can't send a test right now. Try again later."],
  ])("sends nothing when the limiter says %s", async (verdict, error) => {
    rateLimitVerdict.mockResolvedValue(verdict);
    expect(await sendVendorTelegramTest()).toEqual({ success: false, error });
    expect(rateLimitVerdict).toHaveBeenCalledWith({
      bucket: "telegram-test",
      key: "vendor-1",
      limit: 5,
      windowSeconds: 3600,
    });
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  it("is rejected when Telegram refuses the message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendTelegramMessage.mockResolvedValue(false);
    expect(await sendVendorTelegramTest()).toEqual({
      success: true,
      result: "rejected",
    });
  });

  it("sends the fixed text to the session vendor's chat", async () => {
    expect(await sendVendorTelegramTest()).toEqual({
      success: true,
      result: "sent",
    });
    expect(selectEq).toHaveBeenCalledWith("vendor_id", "vendor-1");
    expect(sendTelegramMessage).toHaveBeenCalledExactlyOnceWith(
      42,
      "merqo test message. Alerts from your merqo kits will arrive in this chat.",
      undefined,
    );
  });

  it("is not_linked without a chat", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await sendVendorTelegramTest()).toEqual({
      success: true,
      result: "not_linked",
    });
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  it.each([
    [
      "a failed lookup",
      () =>
        maybeSingle.mockResolvedValue({
          data: null,
          error: { message: "boom" },
        }),
    ],
    ["a thrown timeout", () => maybeSingle.mockRejectedValue(new Error("t"))],
  ])("is failed on %s", async (_, arrange) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    arrange();
    expect(await sendVendorTelegramTest()).toEqual({
      success: true,
      result: "failed",
    });
  });
});
