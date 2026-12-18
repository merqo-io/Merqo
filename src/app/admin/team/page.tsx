import { requireMerqoTeam } from "@/lib/team";
import { PageHeader, Section } from "@merqo/ui";
import { Badge } from "@merqo/ui/primitives";
import { listTeamMembers } from "@/lib/admin";
import { PagedList } from "../paged-list";
import { AddTeamForm } from "./add-team-form";
import { RemoveMember } from "./remove-member";

export const revalidate = 0;

export const metadata = { title: "Team" };

export default async function TeamPage() {
  const { user } = await requireMerqoTeam();
  const team = await listTeamMembers();

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-5 py-8">
      <PageHeader eyebrow="Admin" title="Team">
        Merqo team members can see and manage the whole admin: overview,
        vendors, requests, products, print jobs, billing, feedback, activity and
        this page.
      </PageHeader>

      <Section
        surface="none"
        title="Add a member"
        description="Add by email. The person must have signed in once."
      >
        <AddTeamForm />
      </Section>

      <Section surface="none" title="Members">
        <PagedList className="space-y-2">
          {team.map((m) => (
            <li
              key={m.user_id}
              // secondary treatment — a list row, not the vendor's own active kit
              className="flex items-center justify-between rounded-xl border bg-secondary/30 p-3.5"
            >
              <span className="text-sm">
                {m.email ?? m.user_id}
                {m.user_id === user.id && (
                  <Badge variant="muted" className="ml-2">
                    You
                  </Badge>
                )}
              </span>
              {m.user_id !== user.id && (
                <RemoveMember userId={m.user_id} label={m.email ?? m.user_id} />
              )}
            </li>
          ))}
        </PagedList>
      </Section>
    </main>
  );
}
