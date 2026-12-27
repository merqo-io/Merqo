import { createHash } from "node:crypto";
import {
  ADMIN_PAGE_SIZE,
  adminActivityRange,
  adminAuditEntry,
  type AdminActivityState,
  type AuditLogEntry,
} from "@merqo/ui/admin";
import { z } from "zod";
import { ACTION_ALIASES } from "@/lib/admin-manifest";
import { adminEmailsById } from "@/lib/admin-read";
import { createServiceClient } from "@/lib/supabase/server";
import type { AdminAudit, Json } from "@/lib/types";

type Service = Awaited<ReturnType<typeof createServiceClient>>;
type Detail = Partial<Record<string, Json>>;

const COLUMNS = "id, admin_id, action, target_id, detail, created_at";
const VIEW_ACTION = "view_vendor";

// Actions whose `target_id` is a vendor's user id.
const VENDOR_TARGET = new Set([
  "record_payment",
  "delete_payment",
  "check_first_order",
  "set_trial_uen",
  "override_trial",
  "repush_entitlements",
]);
// Their target and `detail.email` name a colleague, not a vendor.
const TEAM_ACTIONS = new Set(["add_team_member", "remove_team_member"]);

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
const day = (v: Json) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}(T[\d:.+Z-]+)?$/.test(v)
    ? v.slice(0, 10)
    : null;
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
  ["outcome", "Outcome", token],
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

const vendorPage = (email: string) =>
  `/admin/vendors/${encodeURIComponent(email)}`;

function targetOf(
  row: AdminAudit,
  detail: Detail,
  account: string | null,
): { target: string | null; href: string | null } {
  if (account) {
    const href = VENDOR_TARGET.has(row.action) ? vendorPage(account) : null;
    return { target: account, href };
  }
  // The row names the vendor itself: their page is gone once the last kit is
  // revoked. Only a value shaped like an address is printed.
  const stored = z.email().safeParse(detail.email);
  if (!TEAM_ACTIONS.has(row.action) && stored.success) {
    return { target: stored.data, href: vendorPage(stored.data) };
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

  return rows.map((row) => {
    const detail = detailOf(row);
    const { target, href } = targetOf(
      row,
      detail,
      emails.get(row.target_id ?? "") ?? null,
    );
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

/**
 * The `or()` filter for one vendor: rows by them, targeting their account, or
 * naming their email (or the hash a page view stores). Rows that only point at
 * a subscription, order or request id, with no email, cannot be matched.
 */
function vendorFilter(vendor: string, email: string | null): string {
  const filters = [`target_id.eq.${vendor}`, `admin_id.eq.${vendor}`];
  if (email) {
    const address = email.toLowerCase();
    // Quoted: an address may hold characters the filter syntax reserves.
    const quoted = `"${address.replaceAll(/["\\]/g, "\\$&")}"`;
    // Matches the hash `vendors/[email]/page.tsx` writes.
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
    const { fromInclusive, toExclusive } = adminActivityRange(state);
    // The page and the past-the-end count must apply the same filters.
    const matching = (options: { count: "exact"; head?: boolean }) => {
      let query = service.from("admin_audit").select(COLUMNS, options);
      if (vendor) query = query.or(vendorFilter(vendor, email));
      if (state.action) {
        query = query.in("action", storedNames(state.action));
      }
      // Asking for view events by name outranks hiding them.
      if (hideViews && state.action !== VIEW_ACTION) {
        query = query.neq("action", VIEW_ACTION);
      }
      if (fromInclusive) query = query.gte("created_at", fromInclusive);
      if (toExclusive) query = query.lt("created_at", toExclusive);
      return query;
    };
    const start = (state.page - 1) * ADMIN_PAGE_SIZE;
    const { data, count, error } = await matching({ count: "exact" })
      .order("created_at", { ascending: false })
      // Settles equal timestamps, so no row repeats or goes missing across pages.
      .order("id", { ascending: false })
      .range(start, start + ADMIN_PAGE_SIZE - 1);
    // PostgREST rejects an offset past the last row without a count.
    if (error?.code === "PGRST103") {
      const past = await matching({ count: "exact", head: true });
      if (past.error) throw new Error(past.error.message);
      return { rows: [], total: past.count ?? 0, ...named };
    }
    if (error) throw new Error(error.message);
    const rows = await toEntries(service, data as AdminAudit[]);
    return { rows, total: count ?? 0, ...named };
  } catch (err) {
    console.error("admin activity read failed", err);
    return null;
  }
}
