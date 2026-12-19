import { StatTile, StatusBadge } from "@merqo/ui";
import { RelativeTime } from "@/components/relative-time";
import type { VendorActivityResult } from "@/lib/vendor-activity-client";
import { VENDOR_ACTIVITY_STATUS_CONFIG } from "./vendor-activity-status-config";
import { IncidentList } from "./incident-list";

/** One kit's activity summary on the vendor detail page. Every candidate kit
 *  gets a card so a missing one is never ambiguous: a kit that is unreachable
 *  or hasn't shipped `/api/merqo/vendor-activity` shows a muted "Couldn't
 *  load" card, and a vendor the kit has never seen shows "No activity yet". */
export function VendorActivityCard({
  slug,
  result,
  now,
}: {
  slug: string;
  result: VendorActivityResult;
  now: number;
}) {
  if (!result.ok || !result.data.active) {
    return (
      <div className="min-w-0 rounded-xl border border-dashed bg-card p-4 shadow-sm">
        <span className="min-w-0 break-all font-mono text-sm font-semibold">
          {slug}
        </span>
        <p className="mt-3 text-xs text-muted-foreground">
          {result.ok
            ? "No activity yet"
            : `Couldn't load activity from ${slug}`}
        </p>
      </div>
    );
  }
  const { status, metrics, lastActivityAt, incidents, recent } = result.data;

  return (
    <div className="min-w-0 rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 break-all font-mono text-sm font-semibold">
          {slug}
        </span>
        <div className="flex items-center gap-1.5">
          {status && (
            <StatusBadge
              status={status}
              config={VENDOR_ACTIVITY_STATUS_CONFIG}
            />
          )}
        </div>
      </div>

      {status === "attention" && !incidents?.length && !recent?.length && (
        <p className="mt-3 text-xs text-muted-foreground">
          Flagged by the kit without incidents. It reports no reason, so check
          the metrics below.
        </p>
      )}

      {metrics.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          No metrics reported.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3">
          {metrics.map((m) => (
            <StatTile key={m.label} label={m.label} value={m.value} />
          ))}
        </div>
      )}

      <IncidentList incidents={incidents} recent={recent} now={now} />

      <p className="mt-3 text-xs text-muted-foreground">
        {lastActivityAt ? (
          <>
            Last activity <RelativeTime value={lastActivityAt} now={now} />
          </>
        ) : (
          "No activity recorded"
        )}
      </p>
    </div>
  );
}
