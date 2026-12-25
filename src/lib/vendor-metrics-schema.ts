import { z } from "zod";

/** One kit-chosen stat — the kit picks content, units and formatting, since
 *  "stamps redeemed" and "collected this month" aren't the same kind of
 *  number. See docs/superpowers/specs/2026-07-26-vendor-stats-overview-design.md. */
const vendorMetricSchema = z.object({
  key: z.string(),
  label: z.string(),
  value: z.string(),
  hint: z.string().optional(),
});

const cents = z.number().int().nonnegative();
const count = z.number().int().nonnegative();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const period = z.object({ cents, count });
const sales = z.object({
  today: period,
  yesterday: period,
  week: period.nullable(),
});

const paykitOverviewSchema = z.object({
  sales,
  has_sales: z.boolean(),
  refunds: z.object({ today: cents, yesterday: cents, week: cents.nullable() }),
  todo: z.object({
    waiting: z.object({ count, cents }),
    new_inquiries: z.object({ count, event_date: day.nullable() }),
    balances_due: z.object({
      count,
      cents,
      next: z
        .object({
          booking_id: z.string().min(1),
          due_date: day,
          event_date: day,
          cents,
        })
        .nullable(),
    }),
  }),
  coming_up: z
    .array(
      z.object({
        booking_id: z.string().min(1),
        event_date: day,
        balance_cents: cents,
      }),
    )
    .max(3),
  setup: z.object({ payments_ready: z.boolean() }),
});

const qkitOverviewSchema = z.object({
  sales,
  has_sales: z.boolean(),
  setup: z.object({
    has_booth: z.boolean(),
    has_menu: z.boolean(),
    booth_open: z.boolean(),
  }),
});

export type PaykitOverview = z.infer<typeof paykitOverviewSchema>;
export type QkitOverview = z.infer<typeof qkitOverviewSchema>;

export const vendorMetricsPayloadSchema = z.object({
  product: z.string(),
  generated_at: z.string().datetime(),
  metrics: z.array(vendorMetricSchema).max(8),
  // A bad overview costs only the overview, never the kit's tile.
  overview: z
    .union([paykitOverviewSchema, qkitOverviewSchema])
    .optional()
    .catch(undefined),
});
export type VendorMetricsPayload = z.infer<typeof vendorMetricsPayloadSchema>;
