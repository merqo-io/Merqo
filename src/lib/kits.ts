/**
 * The Merqo kit family: the source of truth for the landing page and the
 * dashboard's kit discovery. Static on purpose: no DB read keeps the landing's
 * LCP fast and lets it render even while Supabase is half-provisioned. Every
 * kit here must have a matching `merqo.products` row for the vendor_links FK.
 */

/** Readiness ladder. `pilot-completed` needs a real pilot that has finished
 *  in the field; every kit without that proof is `early-access`. */
export type KitStatus = "pilot-completed" | "early-access";

export const KIT_STATUS_LABEL: Record<KitStatus, string> = {
  "pilot-completed": "Pilot completed Sep 2026",
  "early-access": "Deployed",
};

/** One line under each kit's badge saying what the badge means. */
export const KIT_STATUS_EXPLAINER: Record<KitStatus, string> = {
  "pilot-completed": "Open for founding vendors",
  "early-access": "Early access",
};

/** The only pricing statement on the hub's public pages. */
export const PRICING_LINE = "Try Pro free for 30 days. Free stays free.";

export type Kit = {
  slug: string;
  name: string;
  /** What the vendor gets, as a short action label. Shown as the primary
   *  name in kit navigation, with `name` as secondary text so the brand stays findable. */
  outcome: string;
  /** One-line, plain-language "what it does" for a non-technical vendor. */
  tagline: string;
  /** 2-3 sentence explanation for the dashboard's discovery cards. */
  description: string;
  /** 3-4 short "what you get" bullets for the dashboard's discovery cards. */
  features: string[];
  status: KitStatus;
  /** Where the CTA sends the vendor. */
  href: string;
};

/** An empty or blank env var counts as unset, so a kit cannot drop out of KIT_AUTH_ORIGINS. */
const kitUrl = (value: string | undefined, fallback: string) =>
  value?.trim() || fallback;

/** Set NEXT_PUBLIC_QKIT_URL per environment to override (e.g. a preview deploy). */
const QKIT_URL = kitUrl(
  process.env.NEXT_PUBLIC_QKIT_URL,
  "https://qkit.merqo.io",
);

/** Set NEXT_PUBLIC_LOOPKIT_URL per environment to override. */
const LOOPKIT_URL = kitUrl(
  process.env.NEXT_PUBLIC_LOOPKIT_URL,
  "https://loopkit.merqo.io",
);

/** Set NEXT_PUBLIC_PAYKIT_URL per environment to override. */
const PAYKIT_URL = kitUrl(
  process.env.NEXT_PUBLIC_PAYKIT_URL,
  "https://paykit.merqo.io",
);

/** Set NEXT_PUBLIC_STOCKKIT_URL per environment to override. */
const STOCKKIT_URL = kitUrl(
  process.env.NEXT_PUBLIC_STOCKKIT_URL,
  "https://stockkit.merqo.io",
);

/** Set NEXT_PUBLIC_PRINTKIT_URL per environment to override. */
const PRINTKIT_URL = kitUrl(
  process.env.NEXT_PUBLIC_PRINTKIT_URL,
  "https://printkit.merqo.io",
);

/** Exact origins an emailed auth link may be forwarded to. Staging hosts come
 *  from the env overrides above; no wildcard or suffix matching. */
export const KIT_AUTH_ORIGINS: string[] = [
  QKIT_URL,
  LOOPKIT_URL,
  PAYKIT_URL,
  STOCKKIT_URL,
  PRINTKIT_URL,
];

// Each kit is a standalone product on its own merqo.io subdomain.
export const KITS: Kit[] = [
  {
    slug: "qkit",
    name: "QKit",
    outcome: "Take orders",
    tagline:
      "Take orders and run your queue from a QR code. No app, no hardware.",
    description:
      "Customers scan a QR code to join your queue or place an order, no app download, no extra hardware. You get a dashboard to manage orders, track busy periods, and keep the line moving.",
    features: [
      "QR-code ordering and queueing",
      "Order dashboard",
      "Works on any phone, no app needed",
    ],
    status: "pilot-completed",
    href: QKIT_URL,
  },
  {
    slug: "loopkit",
    name: "LoopKit",
    outcome: "Bring them back",
    tagline: "Stamp cards and points that bring customers back.",
    description:
      "Digital stamp cards and a points system that turns one-time buyers into regulars. Customers collect stamps or points on every visit and redeem rewards you set, no punch cards to lose.",
    features: [
      "Digital stamp cards and points",
      "Custom rewards you set",
      "Free stamps on every QKit order",
    ],
    status: "early-access",
    href: LOOPKIT_URL,
  },
  {
    slug: "paykit",
    name: "PayKit",
    outcome: "Get paid",
    tagline: "Show a PayNow QR, and confirm each payment when it lands.",
    description:
      'Show a PayNow QR at checkout. The customer pays in their banking app and taps "I\'ve paid", then you confirm it. The money goes straight to you, and merqo never holds your money.',
    features: [
      "PayNow QR for each payment",
      'Customer taps "I\'ve paid"',
      "You confirm every payment",
      "Works with QKit orders",
    ],
    status: "early-access",
    href: PAYKIT_URL,
  },
  {
    slug: "stockkit",
    name: "StockKit",
    outcome: "Know your stock",
    tagline: "Track stock in and out, and know what your stock is worth.",
    description:
      "Keep count of your stock, its value and what is running low. Link your QKit menu items and turn it on, and completed orders lower your stock count.",
    features: [
      "Stock in and out",
      "Unit cost and total stock value",
      "Low-stock flag on your dashboard",
      "Works with QKit orders",
    ],
    status: "early-access",
    href: STOCKKIT_URL,
  },
  {
    slug: "printkit",
    name: "PrintKit",
    outcome: "Print orders",
    tagline: "Print QKit orders on a Bluetooth printer.",
    description:
      "PrintKit prints each order from a QKit booth on your Bluetooth printer. Single-printer order tickets are free; routing to several printers and labels are Pro.",
    features: [
      "Print each QKit order on one printer, free",
      "Routing to several printers and labels are Pro",
      "Works with QKit orders",
    ],
    status: "early-access",
    href: PRINTKIT_URL,
  },
];

/** Kits a visitor can join the waitlist for: every kit except the one that finished its pilot. */
export const WAITLISTABLE_SLUGS = KITS.filter(
  (k) => k.status === "early-access",
).map((k) => k.slug);
