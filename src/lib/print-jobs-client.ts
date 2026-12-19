import { z } from "zod";
import type { RegistryRow } from "@/lib/products";
import { fetchKitJson } from "@/lib/kit-action-request";

export const PRINT_JOB_STATUSES = [
  "queued",
  "sent",
  "printed",
  "failed",
] as const;

export type PrintJobStatus = (typeof PRINT_JOB_STATUSES)[number];

type PrintkitSource = Pick<RegistryRow, "slug" | "app_url" | "metrics_secret">;

const printJobSchema = z.object({
  id: z.string(),
  vendorEmail: z.string().nullable(),
  status: z.enum(PRINT_JOB_STATUSES),
  sourceKit: z.string().nullable(),
  sourceRef: z.string().nullable(),
  locationLabel: z.string().nullable(),
  locationRef: z.string().nullable(),
  printerName: z.string().nullable(),
  failureReason: z.string().nullable(),
  createdAt: z.string(),
  sentAt: z.string().nullable(),
  printedAt: z.string().nullable(),
  requeuedAt: z.string().nullable(),
});

const printJobsPayloadSchema = z.object({
  jobs: z.array(printJobSchema),
  counts: z.object({
    queued: z.number(),
    sent: z.number(),
    printed: z.number(),
    failed: z.number(),
  }),
  generatedAt: z.string(),
});

export type PrintJob = z.infer<typeof printJobSchema>;
export type PrintJobsPayload = z.infer<typeof printJobsPayloadSchema>;

export const PRINT_JOBS_LIMIT = 100;

export type PrintJobsFilters = {
  status?: PrintJobStatus;
  email?: string;
  limit?: number;
};

export type PrintJobsResult =
  | { ok: true; data: PrintJobsPayload }
  | { ok: false; reason: string; kind?: "not_found" };

const HTTP_REASONS: Record<number, string> = {
  400: "Invalid filter",
  401: "PrintKit rejected the hub's credentials, check metrics_secret",
};

function failureResult(
  kind: "network" | "http" | "parse" | "schema",
  status: number | null,
): PrintJobsResult {
  if (kind === "network")
    return { ok: false, reason: "PrintKit did not respond" };
  if (kind !== "http") {
    return { ok: false, reason: "PrintKit returned an unexpected response" };
  }
  if (status === 404) {
    return {
      ok: false,
      kind: "not_found",
      reason: "No vendor found for that email",
    };
  }
  return {
    ok: false,
    reason: HTTP_REASONS[status ?? 0] ?? `PrintKit responded ${status}`,
  };
}

/** Recent print jobs across all vendors from printkit. Never throws; any
 *  failure collapses to `ok: false` with a reason the page can show. */
export async function getPrintJobs(
  kit: PrintkitSource | null | undefined,
  filters: PrintJobsFilters = {},
  opts: { timeoutMs?: number } = {},
): Promise<PrintJobsResult> {
  if (!kit) return { ok: false, reason: "PrintKit is not in the registry" };
  if (!kit.app_url || !kit.metrics_secret) {
    return {
      ok: false,
      reason: "PrintKit app URL or metrics secret is missing",
    };
  }

  let url: URL;
  try {
    url = new URL("/api/merqo/print-jobs", kit.app_url);
  } catch {
    return { ok: false, reason: "PrintKit app URL is invalid" };
  }
  if (filters.status) url.searchParams.set("status", filters.status);
  if (filters.email) url.searchParams.set("email", filters.email);
  if (filters.limit) url.searchParams.set("limit", String(filters.limit));

  const result = await fetchKitJson(
    url,
    printJobsPayloadSchema,
    { headers: { Authorization: `Bearer ${kit.metrics_secret}` } },
    opts.timeoutMs ?? 5000,
  );
  if (result.ok) return { ok: true, data: result.data };
  return failureResult(result.kind, result.status);
}
