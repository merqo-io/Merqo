import { Suspense, use } from "react";
import { ElevatedCard, InfoTooltip, formatMoney } from "@merqo/ui";
import { RelativeTime } from "@/components/relative-time";
import type { KitTile } from "@/lib/vendor";
import type { KitSavings } from "@/lib/savings";
import type { VendorMetricsResult } from "@/lib/vendor-metrics-client";
import { tierLabel } from "@merqo/ui";
import { Badge, Skeleton } from "@merqo/ui/primitives";
import { Button } from "@merqo/ui/primitives";
import { UpgradeButton } from "./upgrade-button";
import { DowngradeButton } from "./downgrade-button";
import { VendorMetricList } from "./vendor-metric-list";

function KitMetrics({
  metrics,
  now,
}: {
  metrics: VendorMetricsResult | Promise<VendorMetricsResult>;
  now: number;
}) {
  const result = metrics instanceof Promise ? use(metrics) : metrics;
  return <VendorMetricList result={result} now={now} />;
}

export function VendorKitCard({
  tile,
  savings,
  metrics,
  now,
  hasOwnPlan = true,
}: {
  tile: KitTile;
  savings?: KitSavings;
  metrics: VendorMetricsResult | Promise<VendorMetricsResult>;
  now: number;
  /** False for a kit whose entitlement comes with another kit's plan, so there
   *  is no tier to label or change here. */
  hasOwnPlan?: boolean;
}) {
  const paid = Boolean(tile.plan) && tile.plan !== "free";
  return (
    // primary treatment — this is the vendor's own live, active kit, not a pitch
    <ElevatedCard className="rounded-xl p-5 shadow-none ring-1 ring-foreground/5 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-lg font-bold">{tile.name}</h3>
        <div className="flex items-center gap-1.5">
          {hasOwnPlan &&
            (paid ? (
              <Badge variant="gold">
                {tile.plan ? tierLabel(tile.plan) : "Paid"}
              </Badge>
            ) : (
              <Badge variant="muted">Free</Badge>
            ))}
          <Badge variant="success">Active</Badge>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{tile.tagline}</p>
      {savings && (
        <p className="mt-2 inline-flex flex-wrap items-center gap-1 text-sm text-foreground">
          Est.{" "}
          <span className="font-semibold">
            {formatMoney(savings.costCentsPerMonth)}
          </span>{" "}
          saved this month · ~{savings.hoursPerWeek} hrs/week back
          <InfoTooltip
            ariaLabel="How this estimate is calculated"
            content={
              <>
                A flat per-kit, per-plan estimate, not tracked from your actual
                usage. Based on ~S$18/hr (Singapore hawker-stall staff wage), ×
                hours/week this kit saves you on your current plan × 4.33
                weeks/month.
              </>
            }
          />
        </p>
      )}

      <Suspense fallback={<Skeleton className="mt-4 h-24 w-full" />}>
        <KitMetrics metrics={metrics} now={now} />
      </Suspense>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {tile.href && (
          <Button asChild size="sm">
            <a href={`${tile.href}/dashboard`} target="_blank" rel="noreferrer">
              Open {tile.name}
            </a>
          </Button>
        )}
        {hasOwnPlan &&
          (paid ? (
            <DowngradeButton slug={tile.slug} />
          ) : (
            <UpgradeButton slug={tile.slug} />
          ))}
      </div>
      {!paid && savings && savings.upsideCostCentsPerMonth > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Pro saves{" "}
          <span className="font-medium text-foreground">
            +{formatMoney(savings.upsideCostCentsPerMonth)}
          </span>{" "}
          more (+{savings.upsideHoursPerWeek} hrs/week)
        </p>
      )}

      {tile.lastVerifiedAt && (
        <p className="mt-3 text-xs text-muted-foreground">
          Synced <RelativeTime value={tile.lastVerifiedAt} now={now} />
        </p>
      )}
    </ElevatedCard>
  );
}
