import { requireMerqoTeam } from "@/lib/team";
import { PageHeader } from "@merqo/ui";
import { listAdminAuditEntries } from "@/lib/admin";
import type { AuditLogEntry } from "@merqo/ui";
import { ActivityLog } from "./activity-log";

export const revalidate = 0;

export const metadata = { title: "Activity" };

const RECENT = 100;

function summarizeDetail(detail: unknown): string {
  if (detail === null || typeof detail !== "object" || Array.isArray(detail)) {
    return String(detail);
  }
  const parts = Object.entries(detail as Record<string, unknown>).map(
    ([k, v]) =>
      `${k.replace(/_/g, " ")}: ${typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)}`,
  );
  return parts.join(", ");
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
