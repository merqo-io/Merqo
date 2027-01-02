import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emailConfigured, sendEmail } from "./resend";

const mail = { to: "a@b.sg", subject: "s", text: "t", html: "<p>t</p>" };

describe("resend", () => {
  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "re_key");
    vi.stubEnv("RESEND_FROM", "Merqo <hello@merqo.io>");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reports whether both env vars are set", () => {
    expect(emailConfigured()).toBe(true);
    vi.stubEnv("RESEND_FROM", "");
    expect(emailConfigured()).toBe(false);
  });

  it("posts to Resend with the bearer key", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await sendEmail(mail);
    expect(timeout).toHaveBeenCalledWith(5000);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.signal).toBe(timeout.mock.results[0].value);
    expect(init.headers.Authorization).toBe("Bearer re_key");
    expect(JSON.parse(init.body).to).toEqual(["a@b.sg"]);
  });

  it("throws on a non-2xx response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 422 }),
    );
    await expect(sendEmail(mail)).rejects.toThrow("resend 422");
  });

  it("throws when not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(sendEmail(mail)).rejects.toThrow("not configured");
  });
});
