import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanOrder } from "./store";

const m = vi.hoisted(() => ({
  emailConfigured: vi.fn(() => true),
  sendEmail: vi.fn(),
  vendorEmail: vi.fn(),
}));
vi.mock("@/lib/email/resend", () => ({
  emailConfigured: m.emailConfigured,
  sendEmail: m.sendEmail,
}));
vi.mock("./store", () => ({ vendorEmail: m.vendorEmail }));

import { emailVendor } from "./vendor-email";

const order = (planSlug: string) =>
  ({ id: "order-1", vendorId: "vendor-1", planSlug }) as PlanOrder;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PLAN_ORDERS_RETURN_ORIGIN", "https://merqo.test");
  m.vendorEmail.mockResolvedValue("v@test.sg");
});
afterEach(() => vi.unstubAllEnvs());

describe("emailVendor", () => {
  it.each([
    ["started", "qkit", "Payment confirmed for your Merqo Pro plan"],
    [
      "payment_not_found",
      "event_pass",
      "Payment not found for your Merqo Event Pass",
    ],
  ] as const)("sends the %s email", async (kind, slug, subject) => {
    await emailVendor(order(slug), kind);
    const [mail] = m.sendEmail.mock.calls[0];
    expect(mail).toMatchObject({ to: "v@test.sg", subject });
    expect(mail.text).toContain("team@merqo.io");
    expect(mail.text).toContain("https://merqo.test/dashboard");
    expect(mail.text).not.toMatch(/receipt/i);
  });

  it("escapes an unknown plan name in the HTML", async () => {
    await emailVendor(order("<b>"), "started");
    expect(m.sendEmail.mock.calls[0][0].html).not.toContain("<b>");
  });

  it("swallows a failed send", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.sendEmail.mockRejectedValue(new Error("resend 500"));
    await expect(
      emailVendor(order("qkit"), "started"),
    ).resolves.toBeUndefined();
  });
});
