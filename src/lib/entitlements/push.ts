import { randomInt } from "node:crypto";
import { fetchKitJson } from "@/lib/kit-action-request";
import { loadPlanCatalog } from "@/lib/pricing/catalog";
import { listEntitlementTargets, type RegistryRow } from "@/lib/products";
import { createServiceClient } from "@/lib/supabase/server";
import { entitlementResponseSchema, type EntitlementPayload } from "./contract";
import { deriveEntitlements } from "./derive";
import {
  findVendorId,
  loadVendorEventPasses,
  loadVendorSubscriptions,
} from "./store";
import { loadVendorTrial } from "./trial-store";

type PushTarget = Pick<RegistryRow, "slug" | "app_url" | "provision_secret">;

export type PushResult =
  | { ok: true; status: number }
  | {
      ok: false;
      status: number | null;
      kind: "unconfigured" | "network" | "http" | "parse" | "schema";
    };

/** Failures that can clear on their own within moments. */
export function isTransient(result: PushResult): boolean {
  if (result.ok) return false;
  if (result.kind === "network") return true;
  const { status } = result;
  return status !== null && (status === 429 || status >= 500);
}

/** POST one kit's entitlement. Never throws: a kit without the route yet
 *  (404), a timeout or a network error is a recorded result, not a failure of
 *  the admin action that triggered the push. A transient failure is retried
 *  once with the same body; kits treat a repeated issued_at as a no-op. */
export async function pushKitEntitlement(
  kit: PushTarget,
  payload: EntitlementPayload,
  opts: { timeoutMs?: number; retryDelayMs?: number } = {},
): Promise<PushResult> {
  if (!kit.app_url || !kit.provision_secret) {
    return { ok: false, status: null, kind: "unconfigured" };
  }
  let url: URL;
  try {
    url = new URL("/api/merqo/entitlement", kit.app_url);
  } catch {
    return { ok: false, status: null, kind: "unconfigured" };
  }
  const init: RequestInit = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${kit.provision_secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  };
  const attempt = async (): Promise<PushResult> => {
    const result = await fetchKitJson(
      url,
      entitlementResponseSchema,
      init,
      opts.timeoutMs ?? 5000,
    );
    return result.ok
      ? { ok: true, status: result.status }
      : { ok: false, status: result.status, kind: result.kind };
  };

  const first = await attempt();
  if (!isTransient(first)) return first;
  // Jitter keeps vendors pushed in parallel from retrying in lockstep.
  const delayMs = opts.retryDelayMs ?? randomInt(200, 600);
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return attempt();
}

export interface KitPushOutcome {
  kit: string;
  result: PushResult;
}

function syncStatus(result: PushResult): "ok" | "failed" | "skipped" {
  if (result.ok) return "ok";
  return result.kind === "unconfigured" ? "skipped" : "failed";
}

type ServiceClient = Awaited<ReturnType<typeof createServiceClient>>;

/** Records a push unless a later one is already on the row, and says whether
 *  it did. last_attempt_at carries the payload's issued_at, so the database
 *  compares instants and a slow older push cannot overwrite a newer one. */
async function writeSyncRow(
  supabase: ServiceClient,
  row: {
    vendor_id: string;
    kit_slug: string;
    last_attempt_at: string;
    [column: string]: unknown;
  },
): Promise<boolean> {
  const inserted = await supabase
    .from("entitlement_sync")
    .upsert(row, {
      onConflict: "vendor_id,kit_slug",
      ignoreDuplicates: true,
    })
    .select("kit_slug");
  if (!inserted.error && inserted.data.length > 0) return true;

  const written = inserted.error
    ? inserted
    : await supabase
        .from("entitlement_sync")
        .update(row)
        .eq("vendor_id", row.vendor_id)
        .eq("kit_slug", row.kit_slug)
        .lte("last_attempt_at", row.last_attempt_at)
        .select("kit_slug");
  if (written.error) {
    console.error("entitlement sync: record failed", written.error.message);
    return true;
  }
  return written.data.length > 0;
}

async function recordPush(
  vendorId: string,
  payload: EntitlementPayload,
  result: PushResult,
): Promise<void> {
  const supabase = await createServiceClient();
  const current = await writeSyncRow(supabase, {
    vendor_id: vendorId,
    kit_slug: payload.kit,
    payload,
    last_status: syncStatus(result),
    last_http_status: result.status,
    last_error_kind: result.ok ? null : result.kind,
    last_attempt_at: payload.issued_at,
    ...(result.ok ? { last_success_at: new Date().toISOString() } : {}),
  });
  if (!current) return;

  await mirrorPlan(supabase, payload.email, payload.kit, payload.tier);
}

async function mirrorPlan(
  supabase: ServiceClient,
  email: string,
  kit: string,
  tier: string,
): Promise<void> {
  // The derived tier is the dashboard's plan; kits no longer report one.
  const { error } = await supabase
    .from("vendor_links")
    .update({ plan: tier })
    .eq("email", email.toLowerCase())
    .eq("product_slug", kit);
  if (error)
    console.error("entitlement sync: plan mirror failed", error.message);
}

async function deriveForVendor(vendorId: string, now: Date) {
  const [subscriptions, eventPasses, trial, catalog, targets] =
    await Promise.all([
      loadVendorSubscriptions(vendorId),
      loadVendorEventPasses(vendorId),
      loadVendorTrial(vendorId),
      loadPlanCatalog(),
      listEntitlementTargets(),
    ]);
  const derived = deriveEntitlements({
    subscriptions,
    eventPasses,
    trial,
    catalog,
    liveKits: targets.map((k) => k.slug),
    now,
  });
  return { derived, targets };
}

/** Rewrite vendor_links.plan from merqo's records without contacting any kit,
 *  so legacy kit-reported values and lapsed subscriptions are corrected on
 *  the normal dashboard sync. A vendor with no Merqo account has no records
 *  to derive from and is left alone. Never throws. */
export async function mirrorDerivedPlans(email: string): Promise<void> {
  try {
    const vendorId = await findVendorId(email.toLowerCase());
    if (!vendorId) return;
    const { derived } = await deriveForVendor(vendorId, new Date());
    const supabase = await createServiceClient();
    await Promise.all(
      Object.entries(derived).map(([kit, e]) =>
        mirrorPlan(supabase, email, kit, e.tier),
      ),
    );
  } catch (err) {
    console.error("entitlement sync: plan mirror failed", err);
  }
}

export interface VendorPush {
  target: PushTarget;
  payload: EntitlementPayload;
}

/** What merqo's records say each live and push-only kit should hold for this
 *  vendor right now. Throws when the records cannot be read. */
export async function deriveVendorPushes(
  vendor: { id: string; email: string },
  now: Date = new Date(),
): Promise<VendorPush[]> {
  const { derived, targets } = await deriveForVendor(vendor.id, now);
  return targets.map((target) => ({
    target,
    payload: {
      email: vendor.email.toLowerCase(),
      kit: target.slug,
      ...derived[target.slug],
      issued_at: now.toISOString(),
    },
  }));
}

/** Push one derived payload and record the result in entitlement_sync. */
export async function pushAndRecord(
  vendorId: string,
  { target, payload }: VendorPush,
  opts: { timeoutMs?: number } = {},
): Promise<KitPushOutcome> {
  const result = await pushKitEntitlement(target, payload, opts);
  await recordPush(vendorId, payload, result);
  return { kit: target.slug, result };
}

/** Derive a vendor's entitlements from merqo's own records and push them to
 *  the live and push-only kits (all of them, or just `opts.kits`). Never throws. */
export async function syncVendorEntitlements(
  vendor: { id: string; email: string },
  opts: { kits?: string[]; now?: Date; timeoutMs?: number } = {},
): Promise<KitPushOutcome[]> {
  try {
    const all = await deriveVendorPushes(vendor, opts.now);
    const pushes = all.filter(
      (p) => !opts.kits || opts.kits.includes(p.target.slug),
    );
    const settled = await Promise.allSettled(
      pushes.map((push) =>
        pushAndRecord(vendor.id, push, { timeoutMs: opts.timeoutMs }),
      ),
    );
    return settled.map((s, i): KitPushOutcome => {
      if (s.status === "fulfilled") return s.value;
      console.error("entitlement sync: push failed", s.reason);
      return {
        kit: pushes[i].target.slug,
        result: { ok: false, status: null, kind: "network" },
      };
    });
  } catch (err) {
    console.error("entitlement sync: unexpected failure", err);
    return [];
  }
}
