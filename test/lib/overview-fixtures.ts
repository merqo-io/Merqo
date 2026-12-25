import type { VendorMetricsResult } from "@/lib/vendor-metrics-client";
import type {
  PaykitOverview,
  QkitOverview,
  VendorMetricsPayload,
} from "@/lib/vendor-metrics-schema";

export const qkitOverview = (
  patch: Partial<QkitOverview> = {},
): QkitOverview => ({
  sales: {
    today: { cents: 38000, count: 28 },
    yesterday: { cents: 34000, count: 25 },
    week: { cents: 190000, count: 140 },
  },
  has_sales: true,
  setup: { has_booth: true, has_menu: true, booth_open: true },
  ...patch,
});

export const paykitOverview = (
  patch: Partial<PaykitOverview> = {},
): PaykitOverview => ({
  sales: {
    today: { cents: 4000, count: 3 },
    yesterday: { cents: 4000, count: 2 },
    week: { cents: 24000, count: 12 },
  },
  has_sales: true,
  refunds: { today: 0, yesterday: 0, week: 0 },
  todo: {
    waiting: { count: 3, cents: 3600 },
    new_inquiries: { count: 1, event_date: "2027-01-23" },
    balances_due: {
      count: 1,
      cents: 20000,
      next: {
        booking_id: "b1",
        due_date: "2026-12-31",
        event_date: "2027-01-02",
        cents: 20000,
      },
    },
  },
  coming_up: [
    { booking_id: "b1", event_date: "2027-01-02", balance_cents: 20000 },
    { booking_id: "b2", event_date: "2027-01-09", balance_cents: 45000 },
    { booking_id: "b3", event_date: "2027-01-16", balance_cents: 0 },
  ],
  setup: { payments_ready: true },
  ...patch,
});

export function kitResult(
  slug: string,
  overview: QkitOverview | PaykitOverview | undefined,
  metrics: VendorMetricsPayload["metrics"] = [],
): VendorMetricsResult {
  return {
    ok: true,
    slug,
    data: {
      product: slug,
      generated_at: "2026-12-25T00:00:00.000Z",
      metrics,
      overview,
    },
  };
}
