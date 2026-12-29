import Link from "next/link";
import { requireMerqoTeam } from "@/lib/team";
import { ElevatedCard, EmptyState, PageHeader, ADMIN_MAIN } from "@merqo/ui";
import {
  listPendingRequests,
  vendorEmailsById,
} from "@/lib/subscription-requests";
import { Badge } from "@merqo/ui/primitives";
import { Button } from "@merqo/ui/primitives";
import { PagedList } from "../paged-list";
import { DeclineButton } from "./decline-button";

export const revalidate = 0;

export const metadata = { title: "Requests" };

const KIND_LABELS = {
  upgrade: "Upgrade",
  downgrade: "Downgrade",
  cancel: "Cancel",
} as const;

export default async function RequestsPage() {
  await requireMerqoTeam();
  const requests = await listPendingRequests();
  const emails = await vendorEmailsById(requests.map((r) => r.vendorId));

  return (
    <main className={`${ADMIN_MAIN} space-y-8`}>
      <PageHeader eyebrow="Admin" title="Requests">
        Plan changes vendors asked for from their dashboard. Resolve one by
        making the change on the vendor page.
      </PageHeader>

      {requests.length === 0 ? (
        <EmptyState
          size="compact"
          title="No pending requests. Plan changes vendors ask for show up here."
        />
      ) : (
        <PagedList className="space-y-2">
          {requests.map((r) => {
            const email = emails.get(r.vendorId);
            return (
              <ElevatedCard
                as="li"
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5"
              >
                <div className="space-y-1">
                  <p className="flex items-center gap-2 text-sm">
                    <Badge variant="muted" className="border-0 px-1.5 py-0">
                      {KIND_LABELS[r.kind]}
                    </Badge>
                    <span className="font-medium">{email ?? r.vendorId}</span>
                    <span className="font-mono text-muted-foreground">
                      {r.planSlug}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {r.createdAt.slice(0, 10)}
                    {r.note ? `, ${r.note}` : ""}
                  </p>
                </div>
                {email && (
                  <div className="flex items-center gap-2">
                    <Button asChild size="xs" variant="outline">
                      <Link
                        href={`/admin/vendors/${r.vendorId}?request=${r.id}`}
                      >
                        Resolve
                      </Link>
                    </Button>
                    <DeclineButton
                      requestId={r.id}
                      email={email}
                      kind={r.kind}
                      planSlug={r.planSlug}
                    />
                  </div>
                )}
              </ElevatedCard>
            );
          })}
        </PagedList>
      )}
    </main>
  );
}
