import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  insert: vi.fn(),
  notifyFounder: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "u1" } }, error: null }),
    },
    from: () => ({ insert: m.insert }),
  }),
}));
vi.mock("@/lib/founder-alert", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/founder-alert")>()),
  notifyFounder: m.notifyFounder,
}));

import { submitSupportMessageAction } from "./support";
import { submitFeedbackAction } from "./feedback";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  m.insert.mockResolvedValue({ error: null });
  m.notifyFounder.mockResolvedValue(true);
});

describe("founder alerts after insert", () => {
  it("alerts after a support message is stored", async () => {
    const res = await submitSupportMessageAction({
      category: "billing",
      body: "help",
    });
    expect(res.success).toBe(true);
    expect(m.notifyFounder).toHaveBeenCalledWith(
      'New help request (merqo), category "billing":\nhelp',
    );
  });

  it("alerts after hub feedback is stored", async () => {
    const res = await submitFeedbackAction({ nps: 8, message: "ok" });
    expect(res.success).toBe(true);
    expect(m.notifyFounder).toHaveBeenCalledWith(
      "New feedback on Merqo hub, NPS 8:\nok",
    );
  });

  it("does not alert when the insert fails", async () => {
    m.insert.mockResolvedValue({ error: { message: "rls" } });
    const res = await submitFeedbackAction({ nps: 8 });
    expect(res.success).toBe(false);
    expect(m.notifyFounder).not.toHaveBeenCalled();
  });

  it("keeps the insert successful when the alert fails", async () => {
    m.notifyFounder.mockResolvedValue(false);
    expect((await submitFeedbackAction({ nps: 8 })).success).toBe(true);
    expect(
      (await submitSupportMessageAction({ category: "other", body: "x" }))
        .success,
    ).toBe(true);
  });
});
