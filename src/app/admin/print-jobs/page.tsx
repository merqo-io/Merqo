import { z } from "zod";
import { requireMerqoTeam } from "@/lib/team";
import { PageHeader } from "@merqo/ui";
import { listPushOnlyProducts } from "@/lib/products";
import { vendorIdsByEmail } from "@/lib/admin";
import {
  getPrintJobs,
  PRINT_JOB_STATUSES,
  PRINT_JOBS_LIMIT,
  type PrintJobStatus,
  type PrintJobsResult,
} from "@/lib/print-jobs-client";
import { PrintJobsView } from "./print-jobs-view";

export const revalidate = 0;

export const metadata = { title: "Print jobs" };

type SearchParams = Promise<{ status?: string; email?: string }>;

export default async function AdminPrintJobsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireMerqoTeam();
  const params = await searchParams;
  const status: PrintJobStatus | undefined = PRINT_JOB_STATUSES.find(
    (s) => s === params.status,
  );
  const email = params.email?.trim() || undefined;
  const emailInvalid =
    email !== undefined &&
    (email.length > 254 || !z.email().safeParse(email).success);

  let result: PrintJobsResult | null = null;
  if (!emailInvalid) {
    const kit = await listPushOnlyProducts()
      .then((rows) => rows.find((r) => r.slug === "printkit"))
      .catch(() => undefined);
    result = await getPrintJobs(kit, {
      status,
      email,
      limit: PRINT_JOBS_LIMIT,
    });
  }
  // The lookup only adds links, so the jobs still show when it fails.
  const vendorIds = await vendorIdsByEmail(
    result?.ok ? result.data.jobs.flatMap((job) => job.vendorEmail ?? []) : [],
  ).catch((err: unknown): Record<string, string> => {
    console.error(
      "print jobs: vendor id lookup failed",
      err instanceof Error ? err.message : "unknown",
    );
    return {};
  });
  // eslint-disable-next-line react-hooks/purity -- the wall clock is read once per request on purpose
  const now = Date.now();

  return (
    <main className="mx-auto max-w-7xl px-5 py-8">
      <PageHeader eyebrow="Admin" title="Print jobs">
        Recent PrintKit print jobs across all vendors.
      </PageHeader>

      <div className="mt-6">
        <PrintJobsView
          result={result}
          vendorIds={vendorIds}
          status={status}
          email={email}
          emailInvalid={emailInvalid}
          now={now}
        />
      </div>
    </main>
  );
}
