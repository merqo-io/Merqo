import { readAdminRows } from "@/lib/admin-read";
import { createServiceClient } from "@/lib/supabase/server";
import type { EntitlementPayload } from "./contract";
import { deriveVendorPushes, pushAndRecord, type VendorPush } from "./push";
import { findVendorId } from "./store";

// entitlement_sync holds what each kit was last sent. These helpers compare it
// with what merqo's records derive now and re-send only what is behind.

/** The parts of an entitlement_sync row that decide whether to push again. */
export interface StoredSync {
  lastStatus: "ok" | "failed" | "skipped";
  lastHttpStatus: number | null;
  payload: unknown;
}

interface SyncDbRow {
  vendor_id: string;
  kit_slug: string;
  payload: unknown;
  last_status: StoredSync["lastStatus"];
  last_http_status: number | null;
}

const SYNC_COLUMNS =
  "vendor_id, kit_slug, payload, last_status, last_http_status";
const CONCURRENCY = 4;

function toStored(r: SyncDbRow): StoredSync {
  return {
    lastStatus: r.last_status,
    lastHttpStatus: r.last_http_status,
    payload: r.payload,
  };
}

function instant(value: unknown): unknown {
  return typeof value === "string" ? Date.parse(value) : value;
}

/** A payload reduced to what a kit would act on: fixed field order (jsonb does
 *  not keep key order), timestamps as instants, and no issued_at, which differs
 *  on every derivation. */
function fingerprint(payload: unknown): string {
  const p = (payload ?? {}) as Partial<EntitlementPayload>;
  return JSON.stringify([
    p.email,
    p.kit,
    p.tier,
    p.founder,
    p.stats_window,
    p.event_pass
      ? [instant(p.event_pass.starts_at), instant(p.event_pass.ends_at)]
      : null,
    instant(p.valid_until),
  ]);
}

/** A 404 means the kit has no account for this email, so sending the same
 *  payload again cannot succeed. */
function isUnknownVendor(row: StoredSync): boolean {
  return row.lastStatus === "failed" && row.lastHttpStatus === 404;
}

/** Whether the daily job should send `payload` to the kit `row` belongs to. */
export function needsPush(
  row: StoredSync | undefined,
  payload: EntitlementPayload,
): boolean {
  if (!row) return true;
  if (fingerprint(row.payload) !== fingerprint(payload)) return true;
  return row.lastStatus === "failed" && !isUnknownVendor(row);
}

/** Whether a vendor's own hub sync should send `payload`: failed kits only,
 *  and an unknown-vendor kit only once something has changed, either the
 *  payload or the vendor having just joined that kit. */
export function needsHubPush(
  row: StoredSync | undefined,
  payload: EntitlementPayload,
  newlyActive: boolean,
): boolean {
  if (row?.lastStatus !== "failed") return false;
  return newlyActive || needsPush(row, payload);
}

export interface ReconcileSummary {
  /** Vendors looked at. */
  checked: number;
  /** Kit pushes a kit accepted. */
  pushed: number;
  /** Kit pushes that failed, plus vendors that could not be processed. */
  failed: number;
  /** Vendors left for the next run because the time budget ran out. */
  remaining: number;
}

/** Every vendor with a push on record or an active subscription, those with a
 *  retryable failure first so a short budget is spent on them. */
async function loadCandidates(): Promise<
  { vendorId: string; rows: Map<string, StoredSync> }[]
> {
  const supabase = await createServiceClient();
  const [syncRows, subscriptions] = await Promise.all([
    readAdminRows<SyncDbRow>("entitlement sync read", (from, to) =>
      supabase
        .from("entitlement_sync")
        .select(SYNC_COLUMNS)
        .order("vendor_id")
        .order("kit_slug")
        .range(from, to),
    ),
    readAdminRows<{ vendor_id: string }>(
      "active subscriptions read",
      (from, to) =>
        supabase
          .from("subscriptions")
          .select("vendor_id")
          .eq("status", "active")
          .order("id")
          .range(from, to),
    ),
  ]);

  const byVendor = new Map<string, Map<string, StoredSync>>();
  const rowsFor = (vendorId: string) => {
    const rows = byVendor.get(vendorId) ?? new Map<string, StoredSync>();
    byVendor.set(vendorId, rows);
    return rows;
  };
  for (const r of syncRows) rowsFor(r.vendor_id).set(r.kit_slug, toStored(r));
  for (const s of subscriptions) rowsFor(s.vendor_id);

  const retryable = (rows: Map<string, StoredSync>) =>
    [...rows.values()].some(
      (r) => r.lastStatus === "failed" && !isUnknownVendor(r),
    );
  return [...byVendor]
    .map(([vendorId, rows]) => ({ vendorId, rows }))
    .sort((a, b) => Number(retryable(b.rows)) - Number(retryable(a.rows)));
}

async function pushSelected(
  vendorId: string,
  pushes: VendorPush[],
): Promise<{ pushed: number; failed: number }> {
  const settled = await Promise.allSettled(
    pushes.map((push) => pushAndRecord(vendorId, push)),
  );
  let pushed = 0;
  let failed = 0;
  for (const s of settled) {
    if (s.status === "rejected") failed++;
    else if (s.value.result.ok) pushed++;
    else if (s.value.result.kind !== "unconfigured") failed++;
  }
  return { pushed, failed };
}

async function reconcileVendor(
  vendorId: string,
  rows: Map<string, StoredSync>,
): Promise<{ pushed: number; failed: number }> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.auth.admin.getUserById(vendorId);
  if (error && error.status !== 404)
    throw new Error(`read user: ${error.message}`);
  const email = data?.user?.email;
  if (!email) return { pushed: 0, failed: 0 };

  const pushes = await deriveVendorPushes({ id: vendorId, email });
  return pushSelected(
    vendorId,
    pushes.filter((p) => needsPush(rows.get(p.target.slug), p.payload)),
  );
}

/** Re-send every entitlement that failed, changed or was never sent, starting
 *  no new vendor once `budgetMs` has passed. One vendor's error is counted and
 *  the rest carry on. Throws only when the vendor list cannot be read. */
export async function reconcileEntitlements({
  budgetMs,
}: {
  budgetMs: number;
}): Promise<ReconcileSummary> {
  const deadline = Date.now() + budgetMs;
  const candidates = await loadCandidates();
  const summary = { checked: 0, pushed: 0, failed: 0, remaining: 0 };
  let next = 0;

  const worker = async () => {
    while (next < candidates.length && Date.now() < deadline) {
      const { vendorId, rows } = candidates[next++];
      summary.checked++;
      try {
        const { pushed, failed } = await reconcileVendor(vendorId, rows);
        summary.pushed += pushed;
        summary.failed += failed;
      } catch (err) {
        summary.failed++;
        console.error("entitlement reconcile: vendor failed", vendorId, err);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  summary.remaining = candidates.length - next;
  return summary;
}

/** Re-send one vendor's failed kits, for the vendor's own hub sync.
 *  `newlyActive` are the kits this sync found the vendor in for the first
 *  time. Never throws. */
export async function resyncFailedKits(
  email: string,
  newlyActive: string[],
): Promise<void> {
  try {
    const vendorId = await findVendorId(email);
    if (!vendorId) return;
    const supabase = await createServiceClient();
    const { data, error } = await supabase
      .from("entitlement_sync")
      .select(SYNC_COLUMNS)
      .eq("vendor_id", vendorId)
      .eq("last_status", "failed");
    if (error) throw new Error(`entitlement sync read: ${error.message}`);
    const rows = new Map(
      ((data ?? []) as SyncDbRow[]).map((r) => [r.kit_slug, toStored(r)]),
    );
    if (rows.size === 0) return;

    const pushes = await deriveVendorPushes({ id: vendorId, email });
    await pushSelected(
      vendorId,
      pushes.filter((p) =>
        needsHubPush(
          rows.get(p.target.slug),
          p.payload,
          newlyActive.includes(p.target.slug),
        ),
      ),
    );
  } catch (err) {
    console.error("entitlement resync failed", err);
  }
}
