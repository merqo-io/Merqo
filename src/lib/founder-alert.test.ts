import { afterEach, describe, expect, it, vi } from "vitest";

const sendTelegramMessage = vi.fn();
vi.mock("@/lib/telegram", () => ({
  sendTelegramMessage: (...a: unknown[]) => sendTelegramMessage(...a),
}));

import {
  hubFeedbackAlertText,
  vendorFeedbackAlertText,
  notifyFounder,
  supportAlertText,
} from "./founder-alert";

afterEach(() => {
  vi.unstubAllEnvs();
  sendTelegramMessage.mockReset();
});

describe("notifyFounder", () => {
  it("is a no-op when the chat id is unset", async () => {
    vi.stubEnv("MERQO_FOUNDER_TELEGRAM_CHAT_ID", "");
    expect(await notifyFounder("hi")).toBe(false);
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  it("ignores a non-numeric chat id", async () => {
    vi.stubEnv("MERQO_FOUNDER_TELEGRAM_CHAT_ID", "abc");
    expect(await notifyFounder("hi")).toBe(false);
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  it("sends to the configured chat", async () => {
    vi.stubEnv("MERQO_FOUNDER_TELEGRAM_CHAT_ID", "12345");
    sendTelegramMessage.mockResolvedValue(true);
    expect(await notifyFounder("hi")).toBe(true);
    expect(sendTelegramMessage).toHaveBeenCalledWith(12345, "hi");
  });

  it("swallows a sender failure", async () => {
    vi.stubEnv("MERQO_FOUNDER_TELEGRAM_CHAT_ID", "12345");
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendTelegramMessage.mockRejectedValue(new Error("boom"));
    expect(await notifyFounder("hi")).toBe(false);
  });
});

describe("alert text", () => {
  it("matches the retired trigger wording", () => {
    expect(supportAlertText("bug", "x")).toBe(
      'New help request (merqo), category "bug":\nx',
    );
    expect(supportAlertText("bug", "x", "qkit")).toBe(
      'New help request (qkit), category "bug":\nx',
    );
    expect(vendorFeedbackAlertText("qkit", 4, "meh")).toBe(
      "New feedback on qkit, NPS 4:\nmeh",
    );
    expect(hubFeedbackAlertText(9, "nice")).toBe(
      "New feedback on Merqo hub, NPS 9:\nnice",
    );
    expect(hubFeedbackAlertText(9, null)).toBe(
      "New feedback on Merqo hub, NPS 9",
    );
  });
});
