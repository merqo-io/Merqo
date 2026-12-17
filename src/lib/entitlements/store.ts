import { createServiceClient } from "@/lib/supabase/server";
import { adminEmailsById, readAdminRows } from "@/lib/admin-read";
import type { Plan } from "@/lib/pricing/catalog";
import type { EntitlementPayload } from "./contract";
import type { EventPassInput, SubscriptionInput } from "./derive";
import type { PauseWindow } from "./lifecycle";
import { syncRowGrantsAccess } from "./sync-access";
import { founderUntil, periodEnd } from "./periods";
import {
  closeLapsedCancellations,
  endSubscriptionNow,
} from "./subscription-close";

export {
  cancelSubscription,
  closeLapsedCancellations,
  endSubscriptionNow,
} from "./subscription-close";

// Every caller gates with requireMerqoTeam() first (or acts on the signed-in
// vendor's own id); these helpers run through the service client.

export const FOUNDER_CAP = 20;

export class FounderCapError extends Error {
  constructor() {
    super(`founder cap of ${FOUNDER_CAP} reached`);
  }
}

export class FounderClosedError extends Error {
  constructor() {
    super("founder offer closed");
  }
}

export class PauseError extends Error {
  constructor(
    readonly kind: "cap" | "overlap" | "past" | "inactive" | "late" | "ended",
  ) {
    super(`pause rejected: ${kind}`);
  }
}

export interface PauseRow extends PauseWindow {
  id: string;
  reason: string;
}

export interface SubscriptionRow extends SubscriptionInput {
  id: string;
  interval: "month" | "year";
  currentPeriodStart: string;
  renewalAnchor: string;
  lockedPriceCents: number;
  source: string;
  pauses?: PauseRow[];
}

export interface EventPassRow extends EventPassInput {
  id: string;
  prepaidCents: number;
  settledCups: number | null;
  settledCents: number | null;
  settledAt: string | null;
}

type SyncErrorKind = "unconfigured" | "network" | "http" | "parse" | "schema";

export interface SyncRow {
  kitSlug: string;
  lastStatus: "ok" | "failed" | "skipped";
  lastHttpStatus: number | null;
  lastErrorKind: SyncErrorKind | null;
  lastAttemptAt: string;
  lastSuccessAt: string | null;
  tier: string | null;
}

const SUBSCRIPTION_COLUMNS =
  "id, plan_slug, interval, status, current_period_start, current_period_end, renewal_anchor, locked_price_cents, included_kits, source, founder, founder_until, scheduled_plan_slug, cancel_at_period_end, subscription_pauses(id, starts_on, ends_on, reason)";

type SubscriptionDbRow = {
  id: string;
  plan_slug: string;
  interval: "month" | "year";
  status: string;
  current_period_start: string;
  current_period_end: string;
  renewal_anchor: string;
  locked_price_cents: number;
  included_kits: string[];
  source: string;
  founder: boolean;
  founder_until: string | null;
  scheduled_plan_slug: string | null;
  cancel_at_period_end: boolean;
  subscription_pauses?: {
    id: string;
    starts_on: string;
    ends_on: string;
    reason: string;
  }[];
};

/** A cancelled-at-period-end row stays 'active' in the database until the
 *  daily sweep closes it; readers must not see it as active in that gap. */
function effectiveStatus(r: SubscriptionDbRow): string {
  return r.status === "active" &&
    r.cancel_at_period_end &&
    Date.parse(r.current_period_end) <= Date.now()
    ? "canceled"
    : r.status;
}

function toSubscription(r: SubscriptionDbRow): SubscriptionRow {
  return {
    id: r.id,
    planSlug: r.plan_slug,
    interval: r.interval,
    status: effectiveStatus(r),
    currentPeriodStart: r.current_period_start,
    currentPeriodEnd: r.current_period_end,
    renewalAnchor: r.renewal_anchor,
    lockedPriceCents: r.locked_price_cents,
    includedKits: r.included_kits,
    source: r.source,
    founder: r.founder,
    founderUntil: r.founder_until,
    scheduledPlanSlug: r.scheduled_plan_slug,
    cancelAtPeriodEnd: r.cancel_at_period_end,
    pauses: (r.subscription_pauses ?? []).map((p) => ({
      id: p.id,
      startsOn: p.starts_on,
      endsOn: p.ends_on,
      reason: p.reason,
    })),
  };
}

/** The merqo auth id behind a vendor email, or null if they never signed in. */
export async function findVendorId(email: string): Promise<string | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.rpc("user_id_for_email", {
    p_email: email,
  });
  if (error) throw new Error(`vendor lookup: ${error.message}`);
  return (data as string | null) ?? null;
}

export async function loadVendorSubscriptions(
  vendorId: string,
): Promise<SubscriptionRow[]> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .select(SUBSCRIPTION_COLUMNS)
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`subscriptions read: ${error.message}`);
  return ((data ?? []) as SubscriptionDbRow[]).map(toSubscription);
}

export async function loadVendorEventPasses(
  vendorId: string,
): Promise<EventPassRow[]> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("event_passes")
    .select(
      "id, starts_at, ends_at, prepaid_cents, status, settled_cups, settled_cents, settled_at",
    )
    .eq("vendor_id", vendorId)
    .order("starts_at", { ascending: false });
  if (error) throw new Error(`event passes read: ${error.message}`);
  return (
    (data ?? []) as {
      id: string;
      starts_at: string;
      ends_at: string;
      prepaid_cents: number;
      status: string;
      settled_cups: number | null;
      settled_cents: number | null;
      settled_at: string | null;
    }[]
  ).map((r) => ({
    id: r.id,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    prepaidCents: r.prepaid_cents,
    status: r.status,
    settledCups: r.settled_cups,
    settledCents: r.settled_cents,
    settledAt: r.settled_at,
  }));
}

/** Upper bound on vendors resolved to emails per push-only kit, so one tenant
 *  health render cannot fan out into unbounded auth lookups. */
const MAX_SYNCED_VENDOR_LOOKUPS = 500;

/** Lowercased emails of vendors whose entitlement_sync row for one kit grants
 *  access. Reads every page, then makes a bounded auth lookup per distinct
 *  vendor. Lets tenant health find push-only kit users (printkit), who have no
 *  grant row. */
export async function loadEmailsWithSyncRow(
  kitSlug: string,
): Promise<string[]> {
  const supabase = await createServiceClient();
  const rows = await readAdminRows<{
    vendor_id: string;
    last_status: SyncRow["lastStatus"];
    payload: Partial<EntitlementPayload> | null;
  }>("entitlement sync read", (from, to) =>
    supabase
      .from("entitlement_sync")
      .select("vendor_id, last_status, payload")
      .eq("kit_slug", kitSlug)
      .order("vendor_id")
      .range(from, to),
  );
  const ids = [
    ...new Set(
      rows
        .filter((r) =>
          syncRowGrantsAccess({
            tier: r.payload?.tier ?? null,
            lastStatus: r.last_status,
          }),
        )
        .map((r) => r.vendor_id),
    ),
  ].slice(0, MAX_SYNCED_VENDOR_LOOKUPS);
  const emailById = await adminEmailsById(supabase, ids);
  return [...emailById.values()]
    .filter((e): e is string => e !== null)
    .map((e) => e.toLowerCase());
}

export async function loadSyncRows(vendorId: string): Promise<SyncRow[]> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("entitlement_sync")
    .select(
      "kit_slug, payload, last_status, last_http_status, last_error_kind, last_attempt_at, last_success_at",
    )
    .eq("vendor_id", vendorId)
    .order("kit_slug");
  if (error) throw new Error(`entitlement sync read: ${error.message}`);
  return (
    (data ?? []) as {
      kit_slug: string;
      payload: Partial<EntitlementPayload> | null;
      last_status: SyncRow["lastStatus"];
      last_http_status: number | null;
      last_error_kind: SyncErrorKind | null;
      last_attempt_at: string;
      last_success_at: string | null;
    }[]
  ).map((r) => ({
    kitSlug: r.kit_slug,
    lastStatus: r.last_status,
    lastHttpStatus: r.last_http_status,
    lastErrorKind: r.last_error_kind,
    lastAttemptAt: r.last_attempt_at,
    lastSuccessAt: r.last_success_at,
    tier: r.payload?.tier ?? null,
  }));
}

/** Distinct vendors who hold the founder flag, against the cap of 20. */
export async function countFounders(): Promise<number> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .select("vendor_id")
    .eq("founder", true);
  if (error) throw new Error(`founder count: ${error.message}`);
  return new Set((data ?? []).map((r: { vendor_id: string }) => r.vendor_id))
    .size;
}

/** The vendor's kept founder badge number, or null if they never were one. */
export async function loadFounderNumber(
  vendorId: string,
): Promise<number | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("founder_numbers")
    .select("number")
    .eq("vendor_id", vendorId)
    .maybeSingle();
  if (error) throw new Error(`founder number read: ${error.message}`);
  return (data?.number as number | undefined) ?? null;
}

export interface GrantInput {
  vendorId: string;
  plan: Plan;
  interval: "month" | "year";
  priceCents: number;
  periodStart: Date;
  renewalAnchor: Date;
  founder: boolean;
  /** Renew an existing founder row as a normal subscription. */
  clearFounder?: boolean;
}

/** Create the vendor's subscription to a plan, or update the active one in
 *  place (a vendor has at most one active row per plan). */
export async function grantSubscription(input: GrantInput): Promise<string> {
  const supabase = await createServiceClient();
  const start = input.periodStart;
  const fields = {
    interval: input.interval,
    current_period_start: start.toISOString(),
    current_period_end: periodEnd(start, input.interval).toISOString(),
    renewal_anchor: input.renewalAnchor.toISOString(),
    locked_price_cents: input.priceCents,
    included_kits: input.plan.includedKits,
  };
  const founderFields = input.founder
    ? { founder: true, founder_until: founderUntil(start).toISOString() }
    : {};
  const founderReset = input.clearFounder
    ? { founder: false, founder_until: null }
    : {};

  // A lapsed cancel-scheduled row is still 'active' until the daily sweep and
  // would be reused here; closing it first lets the grant insert a fresh row.
  await closeLapsedCancellations();
  const { data: existing, error: readError } = await supabase
    .from("subscriptions")
    .select("id")
    .eq("vendor_id", input.vendorId)
    .eq("plan_slug", input.plan.slug)
    .eq("status", "active")
    .maybeSingle();
  if (readError) throw new Error(`subscription read: ${readError.message}`);

  const write = existing
    ? supabase
        .from("subscriptions")
        .update({
          ...fields,
          ...founderReset,
          ...founderFields,
          scheduled_plan_slug: null,
          cancel_at_period_end: false,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select("id")
        .single()
    : supabase
        .from("subscriptions")
        .insert({
          vendor_id: input.vendorId,
          plan_slug: input.plan.slug,
          ...fields,
          ...founderFields,
        })
        .select("id")
        .single();
  const { data, error } = await write;
  if (error) {
    if (
      error.code === "23514" &&
      (error.message.includes("founder cap") ||
        error.message.includes("no founder number free"))
    ) {
      throw new FounderCapError();
    }
    if (
      error.code === "23514" &&
      error.message.includes("founder offer closed")
    ) {
      throw new FounderClosedError();
    }
    throw new Error(`grant subscription: ${error.message}`);
  }
  return data.id as string;
}

/** Move a subscription to a dearer plan now, keeping its period and billing
 *  date: the new row is written first so a failure never leaves the vendor
 *  with no plan. */
export async function upgradeSubscription(input: {
  vendorId: string;
  from: SubscriptionRow;
  plan: Plan;
  priceCents: number;
}): Promise<string> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .insert({
      vendor_id: input.vendorId,
      plan_slug: input.plan.slug,
      interval: input.from.interval,
      current_period_start: input.from.currentPeriodStart,
      current_period_end: input.from.currentPeriodEnd,
      renewal_anchor: input.from.renewalAnchor,
      locked_price_cents: input.priceCents,
      included_kits: input.plan.includedKits,
      source: input.from.source,
      scheduled_plan_slug: null,
    })
    .select("id")
    .single();
  if (error) throw new Error(`upgrade subscription: ${error.message}`);
  if (!(await endSubscriptionNow(input.vendorId, input.from.id))) {
    throw new Error("upgrade subscription: old plan was already closed");
  }
  return data.id as string;
}

/** Set (or clear, with null) the plan a subscription changes to at renewal;
 *  false if it was not the vendor's active subscription. */
export async function setScheduledPlan(
  vendorId: string,
  subscriptionId: string,
  planSlug: string | null,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .update({
      scheduled_plan_slug: planSlug,
      updated_at: new Date().toISOString(),
    })
    .eq("id", subscriptionId)
    .eq("vendor_id", vendorId)
    .eq("status", "active")
    .select("id");
  if (error) throw new Error(`schedule plan: ${error.message}`);
  return (data ?? []).length > 0;
}

const PAUSE_ERRORS: [string, PauseError["kind"]][] = [
  ["cap of 92", "cap"],
  ["overlaps", "overlap"],
  ["in the past", "past"],
  ["not active", "inactive"],
  ["no longer active", "inactive"],
  ["after the paid period", "late"],
  ["already ended", "ended"],
];

function pauseFailure(prefix: string, error: { message: string }): Error {
  const known = PAUSE_ERRORS.find(([text]) => error.message.includes(text));
  return known
    ? new PauseError(known[1])
    : new Error(`${prefix}: ${error.message}`);
}

/** Pause an active subscription for [startsOn, endsOn) (YYYY-MM-DD). The
 *  database enforces the 92-days-a-year cap and extends the paid period. */
export async function pauseSubscription(input: {
  subscriptionId: string;
  startsOn: string;
  endsOn: string;
  reason: string;
  createdBy: string;
}): Promise<string> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.rpc("pause_subscription", {
    p_subscription_id: input.subscriptionId,
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn,
    p_reason: input.reason,
    p_created_by: input.createdBy,
  });
  if (error) throw pauseFailure("pause subscription", error);
  return data as string;
}

export async function endPause(pauseId: string, today: string): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase.rpc("end_pause", {
    p_pause_id: pauseId,
    p_today: today,
  });
  if (error) throw pauseFailure("end pause", error);
}

export async function mintEventPass(input: {
  /** Fixed up front by a caller that must find the pass again after a crash. */
  id?: string;
  vendorId: string;
  startsAt: Date;
  endsAt: Date;
  prepaidCents: number;
  createdBy: string;
}): Promise<string> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("event_passes")
    .insert({
      ...(input.id ? { id: input.id } : {}),
      vendor_id: input.vendorId,
      starts_at: input.startsAt.toISOString(),
      ends_at: input.endsAt.toISOString(),
      prepaid_cents: input.prepaidCents,
      created_by: input.createdBy,
    })
    .select("id")
    .single();
  if (error) throw new Error(`mint event pass: ${error.message}`);
  return data.id as string;
}

/** Record the offline settle on one of the vendor's active passes; false if
 *  it was not theirs or is no longer active (cancelled, or settled by a
 *  concurrent click). */
export async function settleEventPass(input: {
  vendorId: string;
  passId: string;
  cents: number;
  settledBy: string;
}): Promise<boolean> {
  const supabase = await createServiceClient();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("event_passes")
    .update({
      status: "settled",
      // Required non-null by the settled CHECK; a flat pass has no cup count.
      settled_cups: 0,
      settled_cents: input.cents,
      settled_at: now,
      settled_by: input.settledBy,
      updated_at: now,
    })
    .eq("id", input.passId)
    .eq("vendor_id", input.vendorId)
    .eq("status", "active")
    .select("id");
  if (error) throw new Error(`settle event pass: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Cancel one of the vendor's active passes; false if it was not theirs. */
export async function cancelEventPass(
  vendorId: string,
  passId: string,
): Promise<boolean> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("event_passes")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", passId)
    .eq("vendor_id", vendorId)
    .eq("status", "active")
    .select("id");
  if (error) throw new Error(`cancel event pass: ${error.message}`);
  return (data ?? []).length > 0;
}
