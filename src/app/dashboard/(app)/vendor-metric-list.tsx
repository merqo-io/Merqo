import { Badge } from "@merqo/ui/primitives";
import { RelativeTime } from "@/components/relative-time";
import { ShowMoreList } from "@/components/dashboard/show-more-list";
import type { VendorMetricsResult } from "@/lib/vendor-metrics-client";

/** The kit tile's stats block — a headline number (the kit's first metric,
 *  in the amber "value moment" accent per the Harbour Control system) plus
 *  up to three supporting figures. A kit that hasn't implemented the
 *  vendor-metrics endpoint yet (or is briefly unreachable) reads as a
 *  pending feature, not a broken one — see
 *  docs/superpowers/specs/2026-07-26-vendor-stats-overview-design.md. */
export function VendorMetricList({
  result,
  now,
}: {
  result: VendorMetricsResult;
  now: number;
}) {
  if (!result.ok || result.data.metrics.length === 0) {
    return (
      <p className="mt-4 text-xs text-muted-foreground">
        Stats aren&apos;t connected here yet.
      </p>
    );
  }

  const [headline, ...rest] = result.data.metrics;

  return (
    <div className="mt-4 border-t pt-4">
      <div className="flex items-baseline gap-2">
        <span className="font-display text-2xl font-bold tabular-nums text-gold-text">
          {headline.value}
        </span>
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {headline.label}
        </span>
      </div>
      {headline.hint && (
        <p className="mt-0.5 text-xs text-muted-foreground">{headline.hint}</p>
      )}

      {rest.length > 0 && (
        <ShowMoreList className="mt-3 flex flex-wrap gap-2" limit={3}>
          {rest.map((m) => (
            <Badge
              key={m.key}
              variant="outline"
              className="gap-1.5 bg-background px-2.5 py-1 font-normal"
            >
              <span className="text-muted-foreground">{m.label}</span>
              <span className="font-medium tabular-nums">{m.value}</span>
            </Badge>
          ))}
        </ShowMoreList>
      )}

      <p className="mt-2 text-xs text-muted-foreground">
        As of <RelativeTime value={result.data.generated_at} now={now} />
      </p>
    </div>
  );
}
