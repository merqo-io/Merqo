import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { sendTelegramMessage, generateLinkToken } from "./telegram";

const ORIGINAL_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

afterEach(() => {
  if (ORIGINAL_TOKEN === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
  else process.env.TELEGRAM_BOT_TOKEN = ORIGINAL_TOKEN;
  vi.restoreAllMocks();
});

const tgReply = (ok: boolean, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => ({ ok }),
});

describe("sendTelegramMessage", () => {
  beforeEach(() => {
    process.env.TELEGRAM_BOT_TOKEN = "test-token-123";
  });

  it("POSTs to the Telegram sendMessage endpoint with chat_id + text", async () => {
    const fetchMock = vi.fn().mockResolvedValue(tgReply(true));
    vi.stubGlobal("fetch", fetchMock);

    await sendTelegramMessage(555, "Your order is ready!");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.telegram.org/bottest-token-123/sendMessage");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    expect(JSON.parse(init.body)).toEqual({
      chat_id: 555,
      text: "Your order is ready!",
      link_preview_options: { is_disabled: true },
    });
  });

  it("attaches a single inline URL button as reply_markup", async () => {
    const fetchMock = vi.fn().mockResolvedValue(tgReply(true));
    vi.stubGlobal("fetch", fetchMock);
    const button = { text: "Track order", url: "https://qkit.merqo.io/o/1" };

    await sendTelegramMessage(555, "Ready", button);

    expect(JSON.parse(fetchMock.mock.calls[0][1].body).reply_markup).toEqual({
      inline_keyboard: [[button]],
    });
  });

  it("no-ops without throwing when TELEGRAM_BOT_TOKEN is unset", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendTelegramMessage(555, "hi")).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("resolves true when Telegram replies 2xx with ok:true", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(tgReply(true)));
    await expect(sendTelegramMessage(555, "hi")).resolves.toBe(true);
  });

  it("resolves false on ok:false in a 2xx body", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(tgReply(false)));
    await expect(sendTelegramMessage(555, "hi")).resolves.toBe(false);
  });

  it("resolves false on a non-2xx reply", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(tgReply(true, 403)));
    await expect(sendTelegramMessage(555, "hi")).resolves.toBe(false);
  });

  it("catches a fetch rejection instead of propagating it", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));
    vi.stubGlobal("fetch", fetchMock);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(sendTelegramMessage(555, "hi")).resolves.toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe("generateLinkToken", () => {
  it("returns a string matching Telegram's deep-link payload charset (<=64 chars)", () => {
    const token = generateLinkToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  });

  it("returns a different token on each call", () => {
    expect(generateLinkToken()).not.toBe(generateLinkToken());
  });
});

it("does not log transport errors that can contain the bot credential", async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token-123");
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValue(
        new Error("https://api.telegram.org/bottest-token-123/sendMessage"),
      ),
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(sendTelegramMessage(555, "hello")).resolves.toBe(false);
  expect(JSON.stringify(log.mock.calls)).not.toContain("test-token-123");
  expect(log).toHaveBeenCalledWith("sendTelegramMessage failed");
  vi.unstubAllEnvs();
});

it("bounds delivery attempts with an abort signal", async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token-123");
  const fetchMock = vi.fn().mockResolvedValue(tgReply(true));
  vi.stubGlobal("fetch", fetchMock);
  await sendTelegramMessage(555, "hello");
  expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  vi.unstubAllEnvs();
});
