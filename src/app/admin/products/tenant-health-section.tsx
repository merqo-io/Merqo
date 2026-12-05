import Link from "next/link";
import { DataTable, StatusBadge, type DataTableColumn } from "@merqo/ui";
import { RelativeTime } from "@/components/relative-time";
import type { RegistryRow } from "@/lib/products";
import { listVendorGrants } from "@/lib/admin";
import { loadEmailsWithSyncRow } from "@/lib/entitlements/store";
import { getTenantHealth, type TenantHealthRow } from "@/lib/tenant-health";
import { Badge } from "@merqo/ui/primitives";
import { VENDOR_ACTIVITY_STATUS_CONFIG } from "../vendors/[email]/vendor-activity-status-config";

const WORST_BADGE: Record<
  TenantHealthRow["worst"],
  { label: string; variant: "soft-destructive" | "muted" | "success" }
> = {
  attention: { label: "Needs attention", variant: "soft-destructive" },
  unknown: { label: "No data", variant: "muted" },
  ok: { label: "OK", variant: "success" },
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

/**
 * Vendors with incidents in the last 72 hours, or work stuck or needing
 * attention, on any kit they are active on. The parent page has already
 * passed the team gate.
 */
export async function TenantHealthSection({
  products,
  pushOnlyProducts = [],
}: {
  products: RegistryRow[];
  /** Push-only kits (printkit): no grants, so a vendor counts as theirs once
   *  an entitlement sync row exists. */
  pushOnlyProducts?: RegistryRow[];
}) {
  const grants = await listVendorGrants();
  // Keyed by lowercased email so a push-only match merges with the grant row,
  // while the original-case address is what kits are called with.
  const byEmail = new Map<string, { email: string; kits: string[] }>(
    grants.map((g) => [
      g.email.toLowerCase(),
      {
        email: g.email,
        kits: g.kits.filter((k) => k.status === "active").map((k) => k.slug),
      },
    ]),
  );
  const pushOnlyEmails = await Promise.all(
    pushOnlyProducts.map(async (p) => {
      try {
        return [p.slug, await loadEmailsWithSyncRow(p.slug)] as const;
      } catch (err) {
        console.error(
          "tenant health: push-only vendor lookup failed",
          p.slug,
          err instanceof Error ? err.message : "unknown",
        );
        return [p.slug, [] as string[]] as const;
      }
    }),
  );
  for (const [slug, emails] of pushOnlyEmails) {
    for (const email of emails) {
      const existing = byEmail.get(email);
      byEmail.set(email, {
        email: existing?.email ?? email,
        kits: [...(existing?.kits ?? []), slug],
      });
    }
  }
  const vendors = [...byEmail.values()].filter((v) => v.kits.length > 0);
  const allProducts = [...products, ...pushOnlyProducts];
  const rows = await getTenantHealth(allProducts, vendors);
  // eslint-disable-next-line react-hooks/purity -- the wall clock is read once per request on purpose
  const now = Date.now();

  const columns: DataTableColumn<TenantHealthRow>[] = [
    {
      header: "Vendor",
      cell: (row) => (
        <Link
          href={`/admin/vendors/${encodeURIComponent(row.email)}`}
          className="font-medium hover:underline"
        >
          {row.email}
        </Link>
      ),
    },
    {
      header: "Overall",
      cell: (row) => {
        const b = WORST_BADGE[row.worst];
        return (
          <Badge variant={b.variant} className="border-0 px-1.5 py-0">
            {b.label}
          </Badge>
        );
      },
    },
    ...allProducts.map((p): DataTableColumn<TenantHealthRow> => ({
      header: p.name,
      cell: (row) => {
        const kit = row.perKit.find((k) => k.slug === p.slug);
        return kit ? (
          <KitCell kit={kit} />
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        );
      },
    })),
    {
      header: "Last incident",
      cell: (row) => {
        const at = lastIncident(row);
        return (
          <span className="text-xs text-muted-foreground">
            {at ? <RelativeTime value={at} now={now} /> : "-"}
          </span>
        );
      },
    },
  ];

  return (
    <section className="mt-10" aria-labelledby="tenant-health-heading">
      <h2
        id="tenant-health-heading"
        className="font-display text-xl font-bold tracking-tight"
      >
        Vendor health
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Vendors with incidents in the last 72 hours, or work stuck or needing
        attention on any kit.
      </p>
      <div className="mt-4 rounded-xl border bg-card p-2 shadow-sm">
        <DataTable
          rows={rows}
          columns={columns}
          getRowKey={(row) => row.email}
          emptyState={
            <span className="block p-6 text-center">
              No vendor has incidents or stuck work right now.
            </span>
          }
        />
      </div>
    </section>
  );
}
