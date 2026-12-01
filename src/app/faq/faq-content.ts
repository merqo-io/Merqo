import type { FaqGroup } from "@merqo/ui";

export const FAQ_TITLE = "Frequently asked questions";

export const FAQ_INTRO =
  "Short answers about Merqo and the family of small-business kits behind it.";

export const FAQ_GROUPS: FaqGroup[] = [
  {
    id: "about-merqo",
    heading: "About Merqo",
    rows: [
      {
        q: "What is Merqo?",
        a: 'Merqo is the house brand behind a family of small-business tools ("kits") for Singapore micro/small sellers. qkit finished its pilot in Sep 2026 and is open for founding vendors, and loopkit, paykit, stockkit, and printkit are deployed, in early access.',
      },
      {
        q: "Who is behind Merqo?",
        a: "Merqo is a personal software project built and run by Clarence Lee. Merqo is not registered with ACRA or incorporated as a company.",
      },
      {
        q: "What does each kit do?",
        a: "qkit finished its pilot in Sep 2026 and is open for founding vendors: take orders and run your queue from a QR code, with no app and no hardware. loopkit, paykit, stockkit and printkit are deployed, in early access: loopkit is stamp cards and points, paykit shows a PayNow QR and you confirm each payment, stockkit tracks stock in and out, and printkit prints qkit orders on a Bluetooth printer.",
      },
    ],
  },
  {
    id: "accounts-and-kits",
    heading: "Accounts and kits",
    rows: [
      {
        q: "Do I need to sign up for every kit separately?",
        a: "No. Each kit runs on its own. Use only the ones you need.",
      },
      {
        q: "Can I use just one kit?",
        a: "Yes. Every kit works standalone. Use only the ones you need.",
      },
      {
        q: "Is Merqo itself something I sign up for separately?",
        a: "No. Merqo is the account and dashboard layer over the kits you already use, not a separate product to purchase.",
      },
      {
        q: "Do I sign in with Google or a password?",
        a: "Either one. The Merqo sign-in page offers Google, or an email and password.",
      },
      {
        q: "Do the kits work together?",
        a: "Two links are still being built: paykit showing a PayNow QR on a qkit order page, and loopkit offering a stamp on a qkit order page. stockkit is not linked to the others.",
      },
      {
        q: "Which plan would suit me?",
        a: "Charging starts 1 January 2027. Free stays free: the whole order flow, including order-ready alerts. Pro is S$19.90 a month or S$199 a year, and an Event Pass is S$14 flat per event for up to 3 consecutive days. The Which plan fits you page at /which-plan suggests a plan for each kind of vendor. Payment is in advance, by PayNow, recorded by hand. Nothing is charged before Merqo is registered as a business.",
      },
      {
        q: "When charging starts, is there a trial?",
        a: "Yes. Each business gets one 30-day Pro trial. It starts at your first order, not from sign-up. We may refuse a trial if the same email, PayNow number or UEN has already had one.",
      },
      {
        q: "When charging starts, what is the founder offer?",
        a: "The first 20 vendors, or 60 days after charging opens, whichever comes first, get Pro at a founder price that is locked for life while they stay subscribed. The waitlist page shows how many spots are left.",
      },
      {
        q: "When charging starts, can I pause or miss a payment?",
        a: "You can pause for up to 3 months in any 12 months. Your data and your price are kept while paused. After a missed payment you get 7 days' grace after your billing date, then your account moves to Free. Your data is kept.",
      },
    ],
  },
  {
    id: "waitlist",
    heading: "Waitlist",
    rows: [
      {
        q: "How do I join the waitlist?",
        a: "Open the waitlist page, pick a kit and type your email. Every kit except qkit is listed: loopkit, paykit, stockkit and printkit.",
      },
      {
        q: "What happens to my email on the waitlist?",
        a: 'We save your email against the kit you pick. The form says "We may email you about this kit." A separate box, not ticked to start with, says "Also send me occasional Merqo updates." and we only record that if you tick it.',
      },
    ],
  },
];
