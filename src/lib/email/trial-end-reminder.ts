const SG_DATE = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function buildTrialEndReminder(
  endsAtIso: string,
  upgradeUrl: string,
  nowMs: number = Date.now(),
): { subject: string; text: string; html: string } {
  const endsMs = new Date(endsAtIso).getTime();
  const date = SG_DATE.format(endsMs);
  const days = Math.ceil((endsMs - nowMs) / 86_400_000);
  const when = days <= 1 ? "tomorrow" : `in ${days} days`;
  const lines = [
    `Your Merqo Pro trial ends on ${date}.`,
    "After that your account stays on Free and all your data is kept. Nothing is charged, because the trial never took a card.",
    "If you want to keep Pro, you can upgrade any time:",
  ];
  return {
    subject: `Your Merqo Pro trial ends ${when}`,
    text: `${lines.join("\n\n")}\n${upgradeUrl}\n`,
    html: `<p>${lines[0]}</p><p>${lines[1]}</p><p>${lines[2]} <a href="${upgradeUrl}">Choose a plan</a></p>`,
  };
}
