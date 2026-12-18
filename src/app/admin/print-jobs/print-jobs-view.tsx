"use client";
import Link from "next/link";
import {
  DataTable,
  EmptyState,
  StatTile,
  StatusBadge,
  useDataTablePage,
  type DataTableColumn,
} from "@merqo/ui";
import { KITS } from "@/lib/kits";
import { RelativeTime } from "@/components/relative-time";
import {
  PRINT_JOB_STATUSES,
  type PrintJob,
  type PrintJobStatus,
  type PrintJobsResult,
} from "@/lib/print-jobs-client";
import { PrintJobsFilters } from "./print-jobs-filters";

const PAGE_SIZE = 20;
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

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function shortId(ref: string): string {
  return ref.length > 10 ? `${ref.slice(0, 8)}…` : ref;
}

function sourceLabel(j: PrintJob): string {
  const kit = KITS.find((k) => k.slug === j.sourceKit)?.name ?? j.sourceKit;
  const ref = j.sourceRef;
  let what: string | null = null;
  if (ref) {
    const label = /^label[-_: ]?(\d+)$/i.exec(ref);
    if (/^receipt/i.test(ref)) what = "Customer receipt";
    else if (label) what = `Label ${label[1]}`;
    else what = shortId(ref);
  }
  return [kit, what].filter(Boolean).join(" · ") || "-";
}

function humanizeReason(reason: string): string {
  return capitalize(reason.replace(/_/g, " ").trim());
}

function columns(now: number): DataTableColumn<PrintJob>[] {
  return [
    {
      header: "Created",
      cell: (j) => (
        <span className="whitespace-nowrap">
          <RelativeTime value={j.createdAt} now={now} variant="datetime" />
        </span>
      ),
    },
    {
      header: "Vendor",
      cell: (j) =>
        j.vendorEmail ? (
          <Link
            href={`/admin/vendors/${encodeURIComponent(j.vendorEmail)}`}
            title={j.vendorEmail}
            className="block max-w-56 truncate hover:underline"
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
        <span className="flex min-w-28 items-center gap-1.5 whitespace-nowrap">
          <StatusBadge status={j.status} config={STATUS_CONFIG} />
          {isStuck(j, now) && (
            <span className="text-xs font-medium text-destructive">Stuck</span>
          )}
        </span>
      ),
    },
    {
      header: "Source",
      cell: (j) => sourceLabel(j),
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
      cell: (j) => (j.failureReason ? humanizeReason(j.failureReason) : "-"),
      className: "min-w-48",
    },
    {
      header: "Printed / sent",
      cell: (j) => {
        const at = j.printedAt ?? j.sentAt;
        return at ? (
          <span className="whitespace-nowrap">
            <RelativeTime value={at} now={now} variant="datetime" />
          </span>
        ) : (
          "-"
        );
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
  return <PrintJobsTable jobs={result.data.jobs} now={now} />;
}

function PrintJobsTable({ jobs, now }: { jobs: PrintJob[]; now: number }) {
  const { page, setPage } = useDataTablePage(jobs.length, PAGE_SIZE);
  return (
    <DataTable
      rows={jobs}
      columns={columns(now)}
      getRowKey={(j) => j.id}
      caption="Recent print jobs"
      pagination={{ page, pageSize: PAGE_SIZE, onPageChange: setPage }}
    />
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
              label={`${capitalize(STATUS_CONFIG[s].label)} (24h)`}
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

      <PrintJobsBody key={`${status}|${email}`} result={result} now={now} />
    </div>
  );
}
