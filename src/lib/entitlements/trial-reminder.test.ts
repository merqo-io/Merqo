import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  emailConfigured: vi.fn(),
  sendEmail: vi.fn(),
  load: vi.fn(),
  claim: vi.fn(),
  release: vi.fn(),
}));
vi.mock("@/lib/email/resend", () => ({
  emailConfigured: m.emailConfigured,
  sendEmail: m.sendEmail,
}));
vi.mock("./trial-store", () => ({
  loadTrialsDueReminder: m.load,
  claimTrialReminder: m.claim,
  releaseTrialReminder: m.release,
}));

import { runTrialReminders } from "./trial-reminder";

const NOW = Date.parse("2027-01-01T02:00:00Z");
const DAY = 86_400_000;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.emailConfigured.mockReturnValue(true);
  m.sendEmail.mockResolvedValue(undefined);
  m.claim.mockResolvedValue(true);
  m.release.mockResolvedValue(undefined);
  m.load.mockResolvedValue([
    { trialId: "t1", email: "a@b.sg", endsAt: "2027-01-03T20:00:00Z" },
  ]);
});

describe("runTrialReminders", () => {
  it("queries the now+1d to now+3d window", async () => {
    await runTrialReminders(NOW);
    const [from, to] = m.load.mock.calls[0];
    expect(from.getTime()).toBe(NOW + DAY);
    expect(to.getTime()).toBe(NOW + 3 * DAY);
  });

  it("claims the trial, then sends", async () => {
    const r = await runTrialReminders(NOW);
    expect(m.claim).toHaveBeenCalledWith("t1");
    expect(m.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "a@b.sg",
        subject: "Your Merqo Pro trial ends in 3 days",
      }),
    );
    expect(m.claim.mock.invocationCallOrder[0]).toBeLessThan(
      m.sendEmail.mock.invocationCallOrder[0],
    );
    expect(m.release).not.toHaveBeenCalled();
    expect(r).toEqual({ due: 1, sent: 1, failed: 0 });
  });

  it("does not send when another run already claimed the trial", async () => {
    m.claim.mockResolvedValue(false);
    const r = await runTrialReminders(NOW);
    expect(m.sendEmail).not.toHaveBeenCalled();
    expect(r).toEqual({ due: 1, sent: 0, failed: 0 });
  });

  it("counts a claim error as failed and sends nothing", async () => {
    m.claim.mockRejectedValue(new Error("db down"));
    const r = await runTrialReminders(NOW);
    expect(m.sendEmail).not.toHaveBeenCalled();
    expect(r).toEqual({ due: 1, sent: 0, failed: 1 });
  });

  it("skips when email is not configured", async () => {
    m.emailConfigured.mockReturnValue(false);
    const r = await runTrialReminders(NOW);
    expect(r.skipped).toBe("email_not_configured");
    expect(m.load).not.toHaveBeenCalled();
  });

  it("releases the claim when the send fails", async () => {
    m.sendEmail.mockRejectedValue(new Error("resend 500"));
    const r = await runTrialReminders(NOW);
    expect(m.release).toHaveBeenCalledWith("t1");
    expect(r).toEqual({ due: 1, sent: 0, failed: 1 });
  });

  it("survives a failed release", async () => {
    m.sendEmail.mockRejectedValue(new Error("resend 500"));
    m.release.mockRejectedValue(new Error("db down"));
    const r = await runTrialReminders(NOW);
    expect(r).toEqual({ due: 1, sent: 0, failed: 1 });
  });

  it("does nothing when no trial is due", async () => {
    m.load.mockResolvedValue([]);
    const r = await runTrialReminders(NOW);
    expect(m.sendEmail).not.toHaveBeenCalled();
    expect(r.due).toBe(0);
  });
});
