import { requireMerqoTeam } from "@/lib/team";
import { createServerClient } from "@/lib/supabase/server";
import { KITS } from "@/lib/kits";
import { NpsCard } from "@/components/nps-card";
import { ElevatedCard, EmptyState, PageHeader, Section } from "@merqo/ui";
import { Badge } from "@merqo/ui/primitives";
import { PagedList } from "../paged-list";
import {
  groupVendorFeedbackByKit,
  type VendorFeedbackRow,
} from "@/lib/vendor-feedback";
import { ADMIN_WIDTH } from "../page-width";

export const revalidate = 0;

export const metadata = { title: "Feedback" };

const FEEDBACK_CAP = 200;
const VENDOR_FEEDBACK_CAP = 500;

function when(iso: string): string {
  return iso.slice(0, 16).replace("T", " ");
}

export default async function AdminFeedbackPage() {
  await requireMerqoTeam();
  const supabase = await createServerClient();

  const { data: rows, error } = await supabase
    .from("feedback")
    .select("id, nps, message, created_at")
    .order("created_at", { ascending: false })
    .limit(FEEDBACK_CAP);
  // A query error is a config/grant fault, NOT "no feedback yet" — surface it
  // loudly rather than silently rendering an empty state.
  if (error) throw new Error(`feedback read failed: ${error.message}`);
  const all = rows ?? [];
  const comments = all.filter((f) => (f.message as string | null)?.trim());

  const { data: vendorRows, error: vendorError } = await supabase
    .from("vendor_feedback")
    .select("id, kit_slug, nps, message, created_at")
    .order("created_at", { ascending: false })
    .limit(VENDOR_FEEDBACK_CAP);
  if (vendorError)
    throw new Error(`vendor_feedback read failed: ${vendorError.message}`);
  const vendorFeedback = (vendorRows ?? []) as VendorFeedbackRow[];
  const byKit = groupVendorFeedbackByKit(vendorFeedback);
  const vendorComments = vendorFeedback.filter((f) => f.message?.trim());

  return (
    <main className={`${ADMIN_WIDTH} px-5 py-8`}>
      <PageHeader eyebrow="Admin" title="Feedback">
        What vendors score and say about each kit.
      </PageHeader>

      <NpsCard
        title={
          all.length >= FEEDBACK_CAP
            ? `Merqo NPS · most recent ${FEEDBACK_CAP} responses`
            : "Merqo NPS"
        }
        scores={all.map((f) => f.nps as number)}
      />

      {comments.length > 0 && (
        <Section surface="none" title="Merqo comments" className="mt-6">
          <PagedList as="div" className="space-y-3">
            {comments.map((f) => (
              <ElevatedCard key={f.id as string} className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <Badge variant="success" className="font-mono font-semibold">
                    NPS {f.nps as number}
                  </Badge>
                  <span className="font-mono text-xs text-muted-foreground">
                    {when(f.created_at as string)}
                  </span>
                </div>
                <p className="mt-2 text-sm">{f.message as string}</p>
              </ElevatedCard>
            ))}
          </PagedList>
        </Section>
      )}

      {all.length === 0 && (
        <EmptyState
          size="compact"
          className="mt-6"
          title="No feedback yet. Scores and comments show up here."
        />
      )}

      <Section
        surface="none"
        title="Vendor feedback by kit"
        description={
          vendorFeedback.length >= VENDOR_FEEDBACK_CAP
            ? `NPS grouped by kit from the most recent ${VENDOR_FEEDBACK_CAP} responses.`
            : "NPS grouped by kit, from scores vendors give inside each kit."
        }
        className="mt-10"
      >
        {byKit.size === 0 ? (
          <EmptyState
            size="compact"
            title="No in-kit scores yet. Scores vendors give inside a kit show up here."
          />
        ) : (
          [...byKit.entries()].map(([kitSlug, kitRows]) => (
            <NpsCard
              key={kitSlug}
              title={KITS.find((k) => k.slug === kitSlug)?.name ?? kitSlug}
              scores={kitRows.map((r) => r.nps)}
            />
          ))
        )}
      </Section>

      {vendorComments.length > 0 && (
        <Section surface="none" title="Vendor comments" className="mt-6">
          <PagedList as="div" className="space-y-3">
            {vendorComments.map((f) => (
              <ElevatedCard key={f.id} className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-xs uppercase tracking-wide text-muted-foreground">
                      {KITS.find((k) => k.slug === f.kit_slug)?.name ??
                        f.kit_slug}
                    </span>
                    <Badge
                      variant="success"
                      className="font-mono font-semibold"
                    >
                      NPS {f.nps}
                    </Badge>
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {when(f.created_at)}
                  </span>
                </div>
                <p className="mt-2 text-sm">{f.message}</p>
              </ElevatedCard>
            ))}
          </PagedList>
        </Section>
      )}
    </main>
  );
}
