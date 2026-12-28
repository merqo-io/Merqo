"use client";
import Link from "next/link";
import {
  DataTable,
  ElevatedCard,
  EmptyState,
  StatusBadge,
  useDataTablePage,
  type DataTableColumn,
} from "@merqo/ui";
import { RelativeTime } from "@/components/relative-time";
import type { TenantHealthRow } from "@/lib/tenant-health";
import { Badge } from "@merqo/ui/primitives";
import { VENDOR_ACTIVITY_STATUS_CONFIG } from "../vendors/[id]/vendor-activity-status-config";

const PAGE_SIZE = 20;

const OVERALL_CONFIG = {
  attention: VENDOR_ACTIVITY_STATUS_CONFIG.attention,
  unknown: { ...VENDOR_ACTIVITY_STATUS_CONFIG.quiet, label: "no data" },
  ok: VENDOR_ACTIVITY_STATUS_CONFIG.healthy,
};

function lastIncident(row: TenantHealthRow): string | null {
  return row.perKit.reduce<string | null>(
    (latest, k) =>
      k.lastAt && (latest === null || k.lastAt > latest) ? k.lastAt : latest,
    null,
  );
}

function KitCell({ kit }: { kit: TenantHealthRow["perKit"][number] }) {
  if (!kit.ok) {
    return <span className="text-xs text-muted-foreground">No data</span>;
  }
  return (
    <span className="flex items-center gap-1.5">
      {kit.status && (
        <StatusBadge
          status={kit.status}
          config={VENDOR_ACTIVITY_STATUS_CONFIG}
        />
      )}
      {kit.incidentCount > 0 && (
        <Badge variant="soft-destructive" className="border-0 px-1.5 py-0">
          {kit.incidentCount} incident{kit.incidentCount === 1 ? "" : "s"}
        </Badge>
      )}
    </span>
  );
}

export function TenantHealthTable({
  rows,
  vendorIds,
  products,
  now,
}: {
  rows: TenantHealthRow[];
  /** Keyed by lowercased email; a vendor with no account has no entry. */
  vendorIds: Record<string, string>;
  products: { slug: string; name: string }[];
  now: number;
}) {
  const { page, setPage } = useDataTablePage(rows.length, PAGE_SIZE);
  const columns: DataTableColumn<TenantHealthRow>[] = [
    {
      header: "Vendor",
      cell: (row) => {
        const vendorId = vendorIds[row.email.toLowerCase()];
        return vendorId ? (
          <Link
            href={`/admin/vendors/${vendorId}`}
            className="font-medium hover:underline"
          >
            {row.email}
          </Link>
        ) : (
          <span className="font-medium">{row.email}</span>
        );
      },
    },
    {
      header: "Overall",
      cell: (row) => <StatusBadge status={row.worst} config={OVERALL_CONFIG} />,
    },
    ...products.map((p): DataTableColumn<TenantHealthRow> => ({
      header: p.name,
      cell: (row) => {
        const kit = row.perKit.find((k) => k.slug === p.slug);
        return kit ? (
          <KitCell kit={kit} />
        ) : (
          <span className="text-xs text-muted-foreground">Not on this kit</span>
        );
      },
    })),
    {
      header: "Last incident",
      cell: (row) => {
        const at = lastIncident(row);
        return (
          <span className="text-xs text-muted-foreground">
            {at ? <RelativeTime value={at} now={now} /> : "None"}
          </span>
        );
      },
    },
  ];

  return (
    <ElevatedCard className="mt-4 p-2">
      <DataTable
        rows={rows}
        columns={columns}
        getRowKey={(row) => row.email}
        emptyState={
          <EmptyState
            size="compact"
            title="No vendor has incidents or stuck work right now."
          />
        }
        pagination={{ page, pageSize: PAGE_SIZE, onPageChange: setPage }}
      />
    </ElevatedCard>
  );
}
