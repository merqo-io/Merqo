import { humanizeSlug } from "@/lib/humanize";
import { requireMerqoTeam } from "@/lib/team";
import { PageHeader } from "@merqo/ui";
import { listAdminAuditEntries } from "@/lib/admin";
import type { AuditLogEntry } from "@merqo/ui";
import { ActivityLog } from "./activity-log";

export const revalidate = 0;

export const metadata = { title: "Activity" };

const RECENT = 100;

const HASH_KEY = /hash|digest/i;

function formatValue(v: unknown): string {
  if (Array.isArray(v)) return v.map(formatValue).join(", ");
  if (v !== null && typeof v === "object") return formatEntries(v);
  return String(v);
}

function formatEntries(obj: object): string {
  return Object.entries(obj)
    .filter(([k]) => !HASH_KEY.test(k))
    .map(([k, v]) => {
      const value = formatValue(v);
      return typeof v === "object" && v !== null
        ? `${humanizeSlug(k).toLowerCase()} (${value})`
        : `${humanizeSlug(k).toLowerCase()}: ${value}`;
    })
    .join(", ");
}

function summarizeDetail(detail: unknown): string {
  return formatValue(detail);
}

export default async function AdminActivityPage() {
  await requireMerqoTeam();
  const rows = await listAdminAuditEntries(RECENT);

  const entries: AuditLogEntry[] = rows.map((r) => ({
    id: r.id,
    actor: r.adminEmail,
    action: r.action,
    target: r.target_id,
    detail: r.detail === null ? null : summarizeDetail(r.detail),
    createdAt: r.created_at,
  }));

  return (
    <main className="mx-auto max-w-7xl px-5 py-8">
      <PageHeader eyebrow="Admin" title="Activity">
        Recent admin actions across the console.
        {rows.length >= RECENT ? ` Showing the latest ${RECENT}.` : ""}
      </PageHeader>

      <div className="mt-6">
        <ActivityLog entries={entries} />
      </div>
    </main>
  );
}
