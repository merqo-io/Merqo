import Link from "next/link";
import {
  DataTable,
  EmptyState,
  StatTile,
  StatusBadge,
  type DataTableColumn,
} from "@merqo/ui";
import { RelativeTime } from "@/components/relative-time";
import {
  PRINT_JOB_STATUSES,
  type PrintJob,
  type PrintJobStatus,
  type PrintJobsResult,
} from "@/lib/print-jobs-client";
import { PrintJobsFilters } from "./print-jobs-filters";

const STUCK_MS = 5 * 60 * 1000;

const STATUS_CONFIG: Record<
  PrintJobStatus,
  { label: string; className: string }
> = {
  queued: {
    label: "queued",
    className: "text-primary border-primary/35 bg-primary/12",
  },
  sent: {
    label: "sent",
    className: "text-secondary-foreground border-secondary/35 bg-secondary/40",
  },
  printed: {
    label: "printed",
    className: "text-accent-foreground border-accent/35 bg-accent/40",
  },
  failed: {
    label: "failed",
    className: "text-destructive border-destructive/35 bg-destructive/12",
  },
};

export function isStuck(job: PrintJob, now: number): boolean {
  if (job.status === "queued") {
    return now - Date.parse(job.createdAt) > STUCK_MS;
  }
  if (job.status === "sent" && !job.printedAt) {
    return now - Date.parse(job.sentAt ?? job.createdAt) > STUCK_MS;
  }
  return false;
}

function columns(now: number): DataTableColumn<PrintJob>[] {
  return [
    {
      header: "Created",
      cell: (j) => (
        <span className="flex flex-col whitespace-nowrap">
          <RelativeTime value={j.createdAt} now={now} />
          <RelativeTime
            value={j.createdAt}
            variant="datetime"
            className="text-xs text-muted-foreground"
          />
        </span>
      ),
    },
    {
      header: "Vendor",
      cell: (j) =>
        j.vendorEmail ? (
          <Link
            href={`/admin/vendors/${encodeURIComponent(j.vendorEmail)}`}
            className="hover:underline"
          >
            {j.vendorEmail}
          </Link>
        ) : (
          <span className="text-muted-foreground">Unknown</span>
        ),
    },
    {
      header: "Status",
      cell: (j) => (
        <span className="flex items-center gap-1.5">
          <StatusBadge status={j.status} config={STATUS_CONFIG} />
          {isStuck(j, now) && (
            <span className="text-xs font-medium text-destructive">Stuck</span>
          )}
        </span>
      ),
    },
    {
      header: "Source",
      cell: (j) =>
        j.sourceKit || j.sourceRef
          ? [j.sourceKit, j.sourceRef].filter(Boolean).join(" ")
          : "-",
    },
    {
      header: "Location",
      cell: (j) =>
        j.locationLabel ??
        (j.locationRef ? (
          <span className="text-muted-foreground">
            {j.locationRef} (unrouted)
          </span>
        ) : (
          "-"
        )),
    },
    { header: "Printer", cell: (j) => j.printerName ?? "-" },
    {
      header: "Failure reason",
      cell: (j) => j.failureReason ?? "-",
      className: "min-w-48",
    },
    {
      header: "Printed / sent",
      cell: (j) => {
        const at = j.printedAt ?? j.sentAt;
        return at ? <RelativeTime value={at} now={now} /> : "-";
      },
    },
  ];
}

function PrintJobsBody({
  result,
  now,
}: {
  result: PrintJobsResult | null;
  now: number;
}) {
  if (!result) return null;
  if (!result.ok && result.kind === "not_found") {
    return (
      <EmptyState
        size="compact"
        title="No vendor found for that email"
        description="Check the address or clear the filter."
      />
    );
  }
  if (!result.ok) {
    return (
      <EmptyState
        size="compact"
        title="Couldn't load print jobs from printkit"
        description={result.reason}
      />
    );
  }
  if (result.data.jobs.length === 0) {
    return (
      <EmptyState
        size="compact"
        title="No print jobs match"
        description="Try clearing the filters."
      />
    );
  }
  return (
    <div className="overflow-x-auto">
      <DataTable
        rows={result.data.jobs}
        columns={columns(now)}
        getRowKey={(j) => j.id}
        caption="Recent print jobs"
      />
    </div>
  );
}

export function PrintJobsView({
  result,
  status,
  email,
  emailInvalid,
  now,
}: {
  result: PrintJobsResult | null;
  status?: PrintJobStatus;
  email?: string;
  emailInvalid: boolean;
  now: number;
}) {
  return (
    <div className="flex flex-col gap-6">
      {result?.ok && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {PRINT_JOB_STATUSES.map((s) => (
            <StatTile
              key={s}
              card
              label={`${STATUS_CONFIG[s].label} (24h)`}
              value={String(result.data.counts[s])}
            />
          ))}
        </div>
      )}

      <PrintJobsFilters status={status} email={email} />
      {emailInvalid && (
        <p role="alert" className="text-sm text-destructive">
          Enter a valid email
        </p>
      )}

      <PrintJobsBody result={result} now={now} />
    </div>
  );
}
