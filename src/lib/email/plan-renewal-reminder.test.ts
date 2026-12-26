import { describe, expect, it } from "vitest";
import { buildPlanRenewalReminder } from "./plan-renewal-reminder";

// 16:30 UTC on 9 January is already 10 January in Singapore.
const END = "2027-01-09T16:30:00Z";
const URL = "https://merqo.test/dashboard";

describe("buildPlanRenewalReminder", () => {
  it("states the plan, Singapore end date, grace end and renewal link", () => {
    const mail = buildPlanRenewalReminder({
      planName: "Pro",
      endsAtIso: END,
      renewUrl: URL,
    });
    expect(mail.subject).toBe("Your Merqo Pro plan ends on 10 Jan 2027");
    expect(mail.text).toContain("does not renew automatically");
    expect(mail.text).toContain("for 7 more days, until 17 Jan 2027");
    expect(mail.text).toContain("keep the days you have already paid for");
    expect(mail.text).toContain(`${URL}\n`);
    expect(mail.html).toContain(`<a href="${URL}">Renew your plan</a>`);
    expect(mail.html).toContain("until 17 Jan 2027");
    expect(mail.text).not.toContain("$");
  });

  it("asks the vendor to contact us, with no link, when they cannot order", () => {
    const mail = buildPlanRenewalReminder({
      planName: "Pro",
      endsAtIso: END,
      renewUrl: null,
    });
    expect(mail.text).toContain("contact us at team@merqo.io");
    expect(mail.html).toContain("contact us at team@merqo.io");
    expect(mail.html).not.toContain("<a ");
    expect(mail.text).not.toContain("http");
    expect(mail.text).not.toContain("PayNow");
  });

  it("escapes the plan name and link in the HTML only", () => {
    const mail = buildPlanRenewalReminder({
      planName: '<b>&"',
      endsAtIso: END,
      renewUrl: 'https://merqo.test/?a=1&b="<x>',
    });
    expect(mail.html).toContain("&lt;b&gt;&amp;&quot;");
    expect(mail.html).toContain(
      'href="https://merqo.test/?a=1&amp;b=&quot;&lt;x&gt;"',
    );
    expect(mail.html).not.toContain("<b>");
    expect(mail.html).not.toContain("<x>");
    expect(mail.text).toContain('<b>&"');
  });
});
