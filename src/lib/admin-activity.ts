import { createHash } from "node:crypto";
import { sgDayKey } from "@merqo/ui";
import {
  ADMIN_PAGE_SIZE,
  adminActivityRange,
  adminAuditEntry,
  type AdminActivityState,
  type AuditLogEntry,
} from "@merqo/ui/admin";
import { z } from "zod";
import { vendorIdsByEmail } from "@/lib/admin";
import { ACTION_ALIASES } from "@/lib/admin-manifest";
import { adminEmailsById, readAdminRows } from "@/lib/admin-read";
import { createServiceClient } from "@/lib/supabase/server";
import type { AdminAudit, Json } from "@/lib/types";

type Service = Awaited<ReturnType<typeof createServiceClient>>;
type Detail = Partial<Record<string, Json>>;

const COLUMNS = "id, admin_id, action, target_id, detail, created_at";
const VIEW_ACTION = "view_vendor";
// Ids per request: each adds 37 characters to the URL PostgREST is called with.
const ID_CHUNK = 100;
// Audit rows can name one of these records and nothing else about the vendor.
const VENDOR_RECORDS = [
  ["subscriptions", "vendor_id"],
  ["event_passes", "vendor_id"],
  ["plan_orders", "vendor_id"],
  ["subscription_requests", "vendor_id"],
  ["support_messages", "user_id"],
] as const;

// Actions whose `target_id` is a vendor's user id.
const VENDOR_TARGET = new Set([
  "record_payment",
  "delete_payment",
  "merqo.payment.record",
  "merqo.payment.delete",
  "check_first_order",
  "set_trial_uen",
  "override_trial",
  "merqo.trial.check-first-order",
  "merqo.trial.set-uen",
  "merqo.trial.override",
  "repush_entitlements",
  "merqo.entitlements.repush",
  "merqo.subscription.grant",
  "merqo.event-pass.mint",
  "view_vendor",
]);
// Their target and `detail.email` name a colleague, not a vendor.
const TEAM_ACTIONS = new Set([
  "add_team_member",
  "remove_team_member",
  "merqo.team.add",
  "merqo.team.remove",
]);

// `guid`: any id Postgres would hold, and nothing that could extend a filter.
const isUuid = (value: unknown): value is string =>
  z.guid().safeParse(value).success;

function detailOf({ detail }: AdminAudit): Detail {
  return detail !== null && typeof detail === "object" && !Array.isArray(detail)
    ? detail
    : {};
}

// An allowlist with a shape check per value, so free text, contact and bank
// details stored in `detail` are never shown.
const money = (v: Json) =>
  typeof v === "number" ? `$${(v / 100).toFixed(2)}` : null;
const token = (v: Json) =>
  typeof v === "string" && /^[A-Za-z][\w-]{0,39}$/.test(v)
    ? v.replaceAll("_", " ")
    : null;
// A timestamp's date part is its UTC day, one behind Singapore for the first
// eight hours. A plain date already names the day.
const day = (v: Json) => {
  if (typeof v !== "string") return null;
  if (!/^\d{4}-\d{2}-\d{2}(T[\d:.+Z-]+)?$/.test(v)) return null;
  return v.includes("T") ? sgDayKey(v) || null : v;
};
const count = (v: Json) => (typeof v === "number" ? String(v) : null);
const yesNo = (v: Json) => {
  if (typeof v !== "boolean") return null;
  return v ? "yes" : "no";
};

const SUMMARY: [string, string, (value: Json) => string | null][] = [
  ["slug", "Kit", token],
  ["plan", "Plan", token],
  ["from", "From", token],
  ["to", "To", token],
  ["interval", "Billed", token],
  // The runner's own outcomes have their own column in the log.
  [
    "outcome",
    "Outcome",
    (v) =>
      v === "started" || v === "completed" || v === "failed" ? null : token(v),
  ],
  ["status", "Status", token],
  ["method", "Method", token],
  ["amount_cents", "Amount", money],
  ["price_cents", "Price", money],
  ["owed_cents", "Owed", money],
  ["prepaid_cents", "Prepaid", money],
  ["settled_cents", "Settled", money],
  ["received_on", "Received", day],
  ["starts_on", "Starts", day],
  ["starts_at", "Starts", day],
  ["ends_on", "Ends", day],
  ["days", "Days", count],
  ["billing_opens_at", "Billing opens", day],
  ["window_start", "Window from", day],
  ["cap_set", "Cap set", yesNo],
  ["founder", "Founder price", yesNo],
  ["scheduled_change_applied", "Scheduled change applied", yesNo],
  ["old_plan_still_open", "Old plan still open", yesNo],
  ["old_plan_unconfirmed", "Old plan status unconfirmed", yesNo],
];

function summarise(detail: Detail): string {
  return SUMMARY.flatMap(([key, label, format]) => {
    const value = detail[key];
    const text = value === undefined ? null : format(value);
    return text === null ? [] : [`${label}: ${text}`];
  }).join(", ");
}

// Digit runs that are not contact details, split out before numbers are masked.
const KEPT = new RegExp(
  `(${[
    // UUIDs
    /(?<![\da-f])[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}(?![\da-f])/,
    // ISO dates
    /(?<!\d)20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?!\d)/,
    // Money with a currency sign
    /(?:\$|\bSGD ?)\d+(?:,\d{3})*(?:\.\d{1,2})?/,
    // Money with cents
    /(?<![\d.,])\d+(?:,\d{3})*\.\d{2}(?!\.?\d)/,
  ]
    .map((pattern) => pattern.source)
    .join("|")})`,
  "i",
);

// A reason is typed freely by staff, and audit rows cannot be edited.
function redact(reason: string): string {
  return (
    reason
      .replaceAll(/[^\s,;]+/g, (word) =>
        word.includes("@") ? "[email]" : word,
      )
      // Splitting on one capture group puts the kept spans at the odd indexes.
      .split(KEPT)
      .map((part, index) =>
        index % 2
          ? part
          : part
              .replaceAll(/\b[TSR]\d{2}[A-Z]{2}\d{4}[A-Z]\b/gi, "[number]")
              .replaceAll(/\+?\d(?:[\s.-]?\d){6,}[A-Z]?/gi, "[number]"),
      )
      .join("")
  );
}

const vendorPage = (vendorId: string) => `/admin/vendors/${vendorId}`;

// The vendor address a row carries. Only a value shaped like one is printed.
function storedEmail(row: AdminAudit, detail: Detail): string | null {
  const stored = z.email().safeParse(detail.email);
  return !TEAM_ACTIONS.has(row.action) && stored.success ? stored.data : null;
}

function targetOf(
  row: AdminAudit,
  detail: Detail,
  account: string | null,
  idByEmail: Record<string, string>,
): { target: string | null; href: string | null } {
  if (account) {
    const href =
      VENDOR_TARGET.has(row.action) && row.target_id
        ? vendorPage(row.target_id)
        : null;
    return { target: account, href };
  }
  const email = storedEmail(row, detail);
  if (email) {
    const vendorId = idByEmail[email.toLowerCase()];
    return { target: email, href: vendorId ? vendorPage(vendorId) : null };
  }
  return { target: row.target_id, href: null };
}

async function toEntries(
  service: Service,
  rows: AdminAudit[],
): Promise<AuditLogEntry[]> {
  const targets = rows
    .filter((r) => VENDOR_TARGET.has(r.action) || TEAM_ACTIONS.has(r.action))
    .map((r) => r.target_id)
    .filter(isUuid);
  const emails = await adminEmailsById(service, [
    ...rows.map((r) => r.admin_id),
    ...targets,
  ]);

  const accountOf = (row: AdminAudit) =>
    emails.get(row.target_id ?? "") ?? null;
  // The lookup only adds links, so the log still shows when it fails.
  const idByEmail = await vendorIdsByEmail(
    rows.flatMap((row) =>
      accountOf(row) ? [] : (storedEmail(row, detailOf(row)) ?? []),
    ),
  ).catch((err: unknown): Record<string, string> => {
    console.error(
      "admin activity: vendor id lookup failed",
      err instanceof Error ? err.message : "unknown",
    );
    return {};
  });

  return rows.map((row) => {
    const detail = detailOf(row);
    const { target, href } = targetOf(row, detail, accountOf(row), idByEmail);
    const entry = adminAuditEntry({
      ...row,
      action: ACTION_ALIASES[row.action] ?? row.action,
      actor: emails.get(row.admin_id),
      target,
      summary: summarise(detail),
    });
    if (entry.reason) entry.reason = redact(entry.reason);
    return href ? { ...entry, targetHref: href } : entry;
  });
}

async function vendorRecordIds(
  service: Service,
  vendor: string,
): Promise<string[]> {
  const found = await Promise.all(
    VENDOR_RECORDS.map(([table, column]) =>
      readAdminRows<{ id: string }>(`${table} read`, (from, to) =>
        service
          .from(table)
          .select("id")
          .eq(column, vendor)
          .order("id")
          .range(from, to),
      ),
    ),
  );
  return found.flatMap((rows) => rows.map((row) => row.id)).filter(isUuid);
}

/**
 * The `or()` filter for one vendor: rows targeting their account, or naming
 * their email (or the hash a page view stores). The record ids are added by the
 * caller. Never by actor: every row here comes from a staff action, so a vendor
 * who is also staff would collect their work on other vendors.
 */
function vendorFilter(vendor: string, email: string | null): string {
  const filters = [`target_id.eq.${vendor}`];
  if (email) {
    const address = email.toLowerCase();
    // Quoted: an address may hold characters the filter syntax reserves.
    const quoted = `"${address.replaceAll(/["\\]/g, "\\$&")}"`;
    // Matches the hash `vendors/[id]/page.tsx` writes.
    const hash = createHash("sha256")
      .update(address)
      .digest("hex")
      .slice(0, 12);
    filters.push(
      `detail->>email.eq.${quoted}`,
      `detail->>email_hash.eq.${hash}`,
    );
  }
  return filters.join(",");
}

/** Every name the audit log holds for one filter choice. */
const storedNames = (action: string) => [
  action,
  ...Object.keys(ACTION_ALIASES).filter((k) => ACTION_ALIASES[k] === action),
];

// Every read of the log applies the same filters.
function logReader(
  service: Service,
  state: AdminActivityState,
  hideViews: boolean,
) {
  const { fromInclusive, toExclusive } = adminActivityRange(state);
  return (columns: string, options?: { count: "exact"; head?: boolean }) => {
    let query = service.from("admin_audit").select(columns, options);
    if (state.action) query = query.in("action", storedNames(state.action));
    // Asking for view events by name outranks hiding them.
    if (hideViews && state.action !== VIEW_ACTION) {
      query = query.neq("action", VIEW_ACTION);
    }
    if (fromInclusive) query = query.gte("created_at", fromInclusive);
    if (toExclusive) query = query.lt("created_at", toExclusive);
    return query;
  };
}

type Reader = ReturnType<typeof logReader>;
type LogPage = { audit: AdminAudit[]; total: number };
type Log = { service: Service; read: Reader };

async function pageInOneQuery(
  read: Reader,
  scope: string | null,
  start: number,
): Promise<LogPage> {
  const matching = (options: { count: "exact"; head?: boolean }) => {
    const query = read(COLUMNS, options);
    return scope ? query.or(scope) : query;
  };
  const { data, count, error } = await matching({ count: "exact" })
    .order("created_at", { ascending: false })
    // Settles equal timestamps, so no row repeats or goes missing across pages.
    .order("id", { ascending: false })
    .range(start, start + ADMIN_PAGE_SIZE - 1);
  // PostgREST rejects an offset past the last row without a count.
  if (error?.code === "PGRST103") {
    const past = await matching({ count: "exact", head: true });
    if (past.error) throw new Error(past.error.message);
    return { audit: [], total: past.count ?? 0 };
  }
  if (error) throw new Error(error.message);
  return { audit: data as unknown as AdminAudit[], total: count ?? 0 };
}

const newestFirst = (a: string, b: string) => {
  if (a === b) return 0;
  return a < b ? 1 : -1;
};

/**
 * For more record ids than one URL holds: reads the matching keys a chunk at a
 * time, merges them here, then fetches only the rows on the asked page.
 */
async function pageAcrossChunks(
  { service, read }: Log,
  scope: string,
  recordIds: string[],
  start: number,
): Promise<LogPage> {
  const narrowed = [() => read("id, created_at").or(scope)];
  for (let at = 0; at < recordIds.length; at += ID_CHUNK) {
    const chunk = recordIds.slice(at, at + ID_CHUNK);
    narrowed.push(() => read("id, created_at").in("target_id", chunk));
  }
  const keys = new Map<string, string>();
  for (const query of narrowed) {
    const found = await readAdminRows("audit read", (from, to) =>
      query().order("id").range(from, to),
    );
    for (const key of found as unknown as AdminAudit[]) {
      keys.set(key.id, key.created_at);
    }
  }
  const pageIds = [...keys]
    .sort(([idA, a], [idB, b]) => newestFirst(a, b) || newestFirst(idA, idB))
    .slice(start, start + ADMIN_PAGE_SIZE)
    .map(([id]) => id);
  if (pageIds.length === 0) return { audit: [], total: keys.size };
  const { data, error } = await service
    .from("admin_audit")
    .select(COLUMNS)
    .in("id", pageIds)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw new Error(error.message);
  return { audit: data as AdminAudit[], total: keys.size };
}

async function vendorPageOfLog(
  log: Log,
  vendor: string,
  email: string | null,
  start: number,
): Promise<LogPage> {
  const recordIds = await vendorRecordIds(log.service, vendor);
  const scope = vendorFilter(vendor, email);
  if (recordIds.length > ID_CHUNK) {
    return pageAcrossChunks(log, scope, recordIds, start);
  }
  const records = recordIds.length
    ? `,target_id.in.(${recordIds.join(",")})`
    : "";
  return pageInOneQuery(log.read, scope + records, start);
}

/**
 * One newest-first page of the audit log, filtered and counted in SQL, or null
 * when it cannot be read. A vendor value that is not a UUID gives no rows,
 * never the whole log.
 */
export async function listActivity(
  state: AdminActivityState,
  { hideViews }: { hideViews: boolean },
): Promise<{
  rows: AuditLogEntry[];
  total: number;
  vendorName?: string | null;
} | null> {
  const asked = state.vendor ?? null;
  if (asked !== null && !isUuid(asked)) {
    return { rows: [], total: 0, vendorName: null };
  }
  try {
    const service = await createServiceClient();
    const vendor = asked?.toLowerCase();
    const email = vendor
      ? ((await adminEmailsById(service, [vendor])).get(vendor) ?? null)
      : null;
    const named = vendor ? { vendorName: email } : undefined;
    const read = logReader(service, state, hideViews);
    const start = (state.page - 1) * ADMIN_PAGE_SIZE;
    const { audit, total } = vendor
      ? await vendorPageOfLog({ service, read }, vendor, email, start)
      : await pageInOneQuery(read, null, start);
    const rows = await toEntries(service, audit);
    return { rows, total, ...named };
  } catch (err) {
    console.error("admin activity read failed", err);
    return null;
  }
}
