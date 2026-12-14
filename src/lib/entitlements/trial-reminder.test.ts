import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  emailConfigured: vi.fn(),
  sendEmail: vi.fn(),
  load: vi.fn(),
  mark: vi.fn(),
}));
vi.mock("@/lib/email/resend", () => ({
  emailConfigured: m.emailConfigured,
  sendEmail: m.sendEmail,
}));
vi.mock("./trial-store", () => ({
  loadTrialsDueReminder: m.load,
  markTrialReminderSent: m.mark,
}));

import { runTrialReminders } from "./trial-reminder";

const NOW = Date.parse("2027-01-01T02:00:00Z");
const DAY = 86_400_000;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.emailConfigured.mockReturnValue(true);
  m.sendEmail.mockResolvedValue(undefined);
  m.mark.mockResolvedValue(undefined);
  m.load.mockResolvedValue([
    { trialId: "t1", email: "a@b.sg", endsAt: "2027-01-03T20:00:00Z" },
  ]);
});

describe("runTrialReminders", () => {
  it("queries the now+2d to now+3d window", async () => {
    await runTrialReminders(NOW);
    const [from, to] = m.load.mock.calls[0];
    expect(from.getTime()).toBe(NOW + 2 * DAY);
    expect(to.getTime()).toBe(NOW + 3 * DAY);
  });

  it("sends then marks the trial", async () => {
    const r = await runTrialReminders(NOW);
    expect(m.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "a@b.sg",
        subject: "Your Merqo Pro trial ends in 3 days",
      }),
    );
    expect(m.mark).toHaveBeenCalledWith("t1");
    expect(r).toEqual({ due: 1, sent: 1, failed: 0 });
  });

  it("skips when email is not configured", async () => {
    m.emailConfigured.mockReturnValue(false);
    const r = await runTrialReminders(NOW);
    expect(r.skipped).toBe("email_not_configured");
    expect(m.load).not.toHaveBeenCalled();
  });

  it("leaves the row unmarked when the send fails", async () => {
    m.sendEmail.mockRejectedValue(new Error("resend 500"));
    const r = await runTrialReminders(NOW);
    expect(m.mark).not.toHaveBeenCalled();
    expect(r).toEqual({ due: 1, sent: 0, failed: 1 });
  });

  it("does nothing when no trial is due", async () => {
    m.load.mockResolvedValue([]);
    const r = await runTrialReminders(NOW);
    expect(m.sendEmail).not.toHaveBeenCalled();
    expect(r.due).toBe(0);
  });
});
