export const WHICH_PLAN_TITLE = "Which plan fits you";

export const WHICH_PLAN_INTRO =
  "Charging starts 1 January 2027. Free stays free: the whole order flow, including order-ready alerts. This is the plan we suggest for each kind of vendor.";

export const PLAN_NAMES = ["Free", "Pro", "Event Pass"] as const;

export type PlanName = (typeof PLAN_NAMES)[number];

export type PlanRow = {
  id: string;
  vendor: string;
  plan: PlanName | "Talk to us";
  why: string;
};

export const PLAN_ROWS: readonly PlanRow[] = [
  {
    id: "event-cart",
    vendor: "Event cart, one event a month or fewer",
    plan: "Event Pass",
    why: "Made for one event at a time, so you only need it when you trade.",
  },
  {
    id: "event-regular",
    vendor: "Event or market vendor, two or more events a month",
    plan: "Pro",
    why: "Regular events add up, and Pro keeps you covered every time you set up.",
  },
  {
    id: "hawker",
    vendor: "Hawker or fixed stall",
    plan: "Pro",
    why: "A stall that trades every day gets the most from the full set of features.",
  },
  {
    id: "home-based",
    vendor: "Home-based seller",
    plan: "Free",
    why: "Start on Free, then move to Pro when you outgrow 1 booth or 6 items.",
  },
  {
    id: "organiser",
    vendor: "Market organiser",
    plan: "Talk to us",
    why: "Organisers run a group of vendors, so we would set up a group arrangement together.",
  },
];

export const PLAN_COVERS: readonly { plan: PlanName; covers: string }[] = [
  {
    plan: "Free",
    covers:
      "S$0. The whole order flow, including order-ready alerts. 1 booth, 6 items, 3 option groups per item. Stats cover today and yesterday.",
  },
  {
    plan: "Pro",
    covers:
      "S$19.90 a month or S$199 a year, covering qkit, printkit and paykit. Unlimited items, extra booths, opening hours, auto stock limits, daily cup caps, labels, the TV queue screen and 7, 30 or 90 day stats.",
  },
  {
    plan: "Event Pass",
    covers:
      "S$14 flat per event, up to 3 consecutive days, bought before the event. It gives you Pro for that window.",
  },
];

export const ORGANISER_CONTACT_HREF = "mailto:team@merqo.io";

export const PAID_TERMS_HEADING = "When charging starts";

export const PAID_TERMS: readonly string[] = [
  "Founder offer: the first 20 vendors, or 60 days after charging opens, whichever comes first. Founders get Pro at a founder price that is locked for life while they stay subscribed.",
  "Trial: one 30-day Pro trial per business. It starts at your first order, not from sign-up. We may refuse a trial if the same email, PayNow number or UEN has already had one.",
  "Pause: you can pause for up to 3 months in any 12 months. Your data and your price are kept while paused.",
  "Missed payment: 7 days' grace after your billing date, then your account moves to Free. Your data is kept.",
  "Changing plan: an upgrade takes effect now, pro-rated. A downgrade takes effect at the end of the period.",
  "Payment is in advance, by PayNow, recorded by hand. Nothing is charged before Merqo is registered as a business.",
];

export const FOUNDER_SPOTS_NOTE =
  "See how many founder spots are left on the waitlist page.";
