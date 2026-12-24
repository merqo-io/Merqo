import { readAdminRows } from "@/lib/admin-read";
import { createServiceClient } from "@/lib/supabase/server";
import type { EntitlementPayload } from "./contract";
import {
  deriveVendorPushes,
  isTransient,
  pushAndRecord,
  type PushResult,
  type VendorPush,
} from "./push";
import { findVendorId } from "./store";

// entitlement_sync holds what each kit was last sent. These helpers compare it
// with what merqo's records derive now and re-send only what is behind.

/** The parts of an entitlement_sync row that decide whether to push again. */
export interface StoredSync {
  lastStatus: "ok" | "failed" | "skipped";
  lastHttpStatus: number | null;
  lastAttemptAt: string;
  payload: unknown;
}

interface SyncDbRow {
  vendor_id: string;
  kit_slug: string;
  payload: unknown;
  last_status: StoredSync["lastStatus"];
  last_http_status: number | null;
  last_attempt_at: string;
}

const SYNC_COLUMNS =
  "vendor_id, kit_slug, payload, last_status, last_http_status, last_attempt_at";
const CONCURRENCY = 4;
// Strikes that stop a run from calling a kit. A failure on a row that had not
// failed before is enough on its own; a row already failing may be one vendor's
// own problem, so it takes three in a row.
const STRIKE_LIMIT = 3;

function toStored(r: SyncDbRow): StoredSync {
  return {
    lastStatus: r.last_status,
    lastHttpStatus: r.last_http_status,
    lastAttemptAt: r.last_attempt_at,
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

/** A 404 is how a kit says it has no account for this email. */
function isUnknownVendor(row: StoredSync): boolean {
  return row.lastStatus === "failed" && row.lastHttpStatus === 404;
}

function isChanged(row: StoredSync, payload: EntitlementPayload): boolean {
  return fingerprint(row.payload) !== fingerprint(payload);
}

function isRetryable(row: StoredSync): boolean {
  return row.lastStatus === "failed" && !isUnknownVendor(row);
}

/** Whether the payload gives the vendor anything a free account lacks. */
function grantsAccess(p: EntitlementPayload): boolean {
  return (
    p.tier !== "free" ||
    p.founder ||
    (p.event_pass !== null &&
      Date.parse(p.event_pass.ends_at) > Date.parse(p.issued_at))
  );
}

/** Whether the daily job should send `payload` to the kit `row` belongs to.
 *  An unchanged unknown-vendor kit is still retried while the vendor is owed
 *  something there: the account may have been created since, with nothing else
 *  to trigger a push. */
export function needsPush(
  row: StoredSync | undefined,
  payload: EntitlementPayload,
): boolean {
  if (!row || row.lastStatus === "skipped" || isChanged(row, payload)) {
    return true;
  }
  if (row.lastStatus === "ok") return false;
  return !isUnknownVendor(row) || grantsAccess(payload);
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
  return newlyActive || !isUnknownVendor(row) || isChanged(row, payload);
}

export interface PushCounts {
  /** Kit pushes a kit accepted. */
  pushed: number;
  /** Kit pushes that failed, plus vendors that could not be processed. */
  failed: number;
  /** Kit pushes answered 404: no account on that kit, or no route. */
  unknown: number;
  /** Kit pushes not attempted because the kit was failing in this run. */
  skipped: number;
}

export interface ReconcileSummary extends PushCounts {
  /** Vendors looked at. */
  checked: number;
  /** Vendors left for the next run because the time budget ran out. */
  remaining: number;
}

interface Candidate {
  vendorId: string;
  rows: Map<string, StoredSync>;
}

/** Sort key: vendors with a retryable failure, then those never pushed to,
 *  then the rest, each group least recently attempted first. A vendor whose
 *  pushes were just attempted moves behind its group, so a failure that never
 *  clears cannot hold the front of the queue. */
function rank({ rows }: Candidate): [number, number] {
  const all = [...rows.values()];
  const retryable = all.filter(isRetryable);
  const latest = (list: StoredSync[]) =>
    Math.max(...list.map((r) => Date.parse(r.lastAttemptAt)));
  if (retryable.length > 0) return [0, latest(retryable)];
  if (all.length === 0) return [1, 0];
  return [2, latest(all)];
}

/** Every vendor with a push on record or an active subscription, in the order
 *  a short time budget should be spent on them. */
async function loadCandidates(): Promise<Candidate[]> {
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

  return [...byVendor]
    .map(([vendorId, rows]) => ({ vendorId, rows }))
    .sort((a, b) => {
      const [groupA, attemptA] = rank(a);
      const [groupB, attemptB] = rank(b);
      return groupA - groupB || attemptA - attemptB;
    });
}

/** Stops a run from spending its budget on a kit that is down. */
function kitBreaker() {
  const strikes = new Map<string, number>();
  const isOpen = (kit: string) => (strikes.get(kit) ?? 0) >= STRIKE_LIMIT;
  return {
    isOpen,
    record(kit: string, result: PushResult, wasFailing: boolean) {
      if (isOpen(kit)) return;
      const weight = wasFailing ? 1 : STRIKE_LIMIT;
      strikes.set(
        kit,
        isTransient(result) ? (strikes.get(kit) ?? 0) + weight : 0,
      );
    },
  };
}

function noPushes(): PushCounts {
  return { pushed: 0, failed: 0, unknown: 0, skipped: 0 };
}

async function pushSelected(
  vendorId: string,
  pushes: VendorPush[],
  rows: Map<string, StoredSync>,
  breaker = kitBreaker(),
): Promise<PushCounts> {
  const counts = noPushes();
  const open = pushes.filter((p) => !breaker.isOpen(p.target.slug));
  counts.skipped = pushes.length - open.length;
  const settled = await Promise.allSettled(
    open.map((push) => pushAndRecord(vendorId, push)),
  );
  for (const s of settled) {
    if (s.status === "rejected") {
      counts.failed++;
      continue;
    }
    const { kit, result } = s.value;
    breaker.record(kit, result, rows.get(kit)?.lastStatus === "failed");
    if (result.ok) counts.pushed++;
    else if (result.status === 404) counts.unknown++;
    else if (result.kind !== "unconfigured") counts.failed++;
  }
  return counts;
}

async function reconcileVendor(
  { vendorId, rows }: Candidate,
  breaker: ReturnType<typeof kitBreaker>,
): Promise<PushCounts> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.auth.admin.getUserById(vendorId);
  if (error && error.status !== 404)
    throw new Error(`read user: ${error.message}`);
  const email = data?.user?.email;
  if (!email) return noPushes();

  const pushes = await deriveVendorPushes({ id: vendorId, email });
  return pushSelected(
    vendorId,
    pushes.filter((p) => needsPush(rows.get(p.target.slug), p.payload)),
    rows,
    breaker,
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
  const breaker = kitBreaker();
  const summary = { checked: 0, ...noPushes(), remaining: 0 };
  let next = 0;

  const worker = async () => {
    while (next < candidates.length && Date.now() < deadline) {
      const candidate = candidates[next++];
      summary.checked++;
      try {
        const counts = await reconcileVendor(candidate, breaker);
        summary.pushed += counts.pushed;
        summary.failed += counts.failed;
        summary.unknown += counts.unknown;
        summary.skipped += counts.skipped;
      } catch (err) {
        summary.failed++;
        console.error(
          "entitlement reconcile: vendor failed",
          candidate.vendorId,
          err,
        );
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
      rows,
    );
  } catch (err) {
    console.error("entitlement resync failed", err);
  }
}
