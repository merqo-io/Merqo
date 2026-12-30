import { EmptyState, formatMoney } from "@merqo/ui";
import { ProductHealthBadge } from "./product-health-badge";
import { DollarSign, Unplug, Users } from "lucide-react";
import type { MetricsResult } from "@/lib/metrics-client";
import { classifyHealth } from "@/lib/health";
import { computeTrend } from "@/lib/format";
import { TrendIndicator } from "@/components/dashboard/trend-indicator";
import { Badge } from "@merqo/ui/primitives";

const UNREACHABLE_LABEL: Record<
  Extract<MetricsResult, { ok: false }>["reason"],
  string
> = {
  auth: "Auth error",
  bad_shape: "Bad response",
  unreachable: "Unavailable",
};

function TileName({ name }: { name: string }) {
  return (
    <h3 className="min-w-0 font-display text-lg font-bold wrap-anywhere">
      {name}
    </h3>
  );
}

export function ProductTile({
  name,
  result,
  now,
}: {
  name: string;
  /** `null` when the kit is deliberately not connected, so nothing was asked. */
  result: MetricsResult | null;
  now: number;
}) {
  if (result === null) {
    return (
      <div className="rounded-xl border border-dashed p-5">
        <div className="flex items-center justify-between gap-3">
          <TileName name={name} />
          <Badge variant="outline" className="shrink-0 gap-1.5">
            <Unplug aria-hidden className="size-3.5" />
            Not connected
          </Badge>
        </div>
        <EmptyState
          size="compact"
          title="No metrics to show"
          description="This kit does not send metrics to the hub."
        />
      </div>
    );
  }

  if (!result.ok) {
    const label = UNREACHABLE_LABEL[result.reason];
    return (
      <div className="rounded-xl border border-dashed p-5">
        <div className="flex items-center justify-between gap-3">
          <TileName name={name} />
          <Badge variant="soft-destructive">{label}</Badge>
        </div>
        <EmptyState
          size="compact"
          title="Metrics unavailable"
          description="No live metrics right now."
        />
      </div>
    );
  }

  const d = result.data;
  const status = classifyHealth(result, now);
  const ordersTrend = computeTrend(d.orders_7d, d.orders_prev_7d);
  const chips: [string, string][] = [
    ["GMV (30d)", formatMoney(d.gmv_cents_30d)],
    ["Signups (7d)", String(d.signups_7d)],
    ["Pro vendors", String(d.pro_vendors)],
  ];

  return (
    // secondary treatment — a listing tile, not the vendor's own active kit
    <div className="rounded-xl border bg-secondary/30 p-5">
      <div className="flex items-center justify-between gap-3">
        <TileName name={name} />
        <ProductHealthBadge status={status} />
      </div>

      {d.pending_upgrade_requests > 0 && (
        <Badge variant="gold" className="mt-2">
          {d.pending_upgrade_requests} upgrade request
          {d.pending_upgrade_requests === 1 ? "" : "s"}
        </Badge>
      )}

      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <DollarSign className="size-3.5" />
            Revenue (30d)
          </div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums">
            {formatMoney(d.revenue_cents_30d)}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <Users className="size-3.5" />
            Active vendors
          </div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums">
            {d.active_vendors}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Badge variant="outline" className="gap-1.5 bg-background px-2.5 py-1">
          <span className="text-muted-foreground">Orders (7d)</span>
          <span className="font-medium tabular-nums">{d.orders_7d}</span>
          <TrendIndicator trend={ordersTrend} />
          {ordersTrend.pct !== null && (
            <span className="text-muted-foreground">vs prior 7d</span>
          )}
        </Badge>
        {chips.map(([k, v]) => (
          <Badge
            key={k}
            variant="outline"
            className="gap-1.5 bg-background px-2.5 py-1"
          >
            <span className="text-muted-foreground">{k}</span>
            <span className="font-medium tabular-nums">{v}</span>
          </Badge>
        ))}
      </div>
    </div>
  );
}
