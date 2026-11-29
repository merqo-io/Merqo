import { requireMerqoTeam } from "@/lib/team";
import { PageHeader } from "@merqo/ui";
import { listAdminAuditEntries } from "@/lib/admin";
import type { AuditLogEntry } from "@merqo/ui";
import { ActivityLog } from "./activity-log";

export const revalidate = 0;

export const metadata = { title: "Activity" };

export default async function AdminActivityPage() {
  await requireMerqoTeam();
  const rows = await listAdminAuditEntries(100);

  const entries: AuditLogEntry[] = rows.map((r) => ({
    id: r.id,
    actor: r.adminEmail,
    action: r.action,
    target: r.target_id,
    detail: r.detail === null ? null : JSON.stringify(r.detail),
    createdAt: r.created_at,
  }));

  return (
    <main className="mx-auto max-w-5xl px-5 py-8">
      <PageHeader eyebrow="Admin" title="Activity">
        Recent admin actions across the console.
      </PageHeader>

      <div className="mt-6">
        <ActivityLog entries={entries} />
      </div>
    </main>
  );
}
