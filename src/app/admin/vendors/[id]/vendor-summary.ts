import type { AdminAttentionItem, AdminKeyFact } from "@merqo/ui/admin";
import type { VendorActivityStatus } from "@merqo/ui/contracts";
import { subscriptionPhase } from "@/lib/entitlements/lifecycle";
import { formatFounderNumber } from "@/lib/entitlements/founder";
import type {
  EventPassRow,
  SubscriptionRow,
  SyncRow,
} from "@/lib/entitlements/store";
import { isTrialLive, trialDaysLeft } from "@/lib/entitlements/trial";
import type { TrialRow } from "@/lib/entitlements/trial-store";
import { KITS } from "@/lib/kits";
import { planLabel } from "@/lib/pricing/format";
import type { VendorActivityResult } from "@/lib/vendor-activity-client";
import type { VendorGrant } from "@/lib/vendor-grants";
import { formatDay } from "./format-day";
import { syncFailureLabel } from "./subscription-labels";

const kitName = (slug: string) =>
  KITS.find((k) => k.slug === slug)?.name ?? slug;

// Most urgent first.
const URGENT: VendorActivityStatus[] = ["attention", "expiring", "stuck"];
const CALM: VendorActivityStatus[] = ["quiet", "new", "healthy"];

/**
 * The header's status: the most urgent one any kit reports. A kit that could
 * not be read may be in trouble, so nothing calm is claimed without it.
 */
export function headerStatus(
  results: VendorActivityResult[],
): VendorActivityStatus | null {
  const reported = results.flatMap((r) =>
    r.ok && r.data.active && r.data.status ? [r.data.status] : [],
  );
  const allRead = results.every((r) => r.ok);
  const order = allRead ? [...URGENT, ...CALM] : URGENT;
  return order.find((status) => reported.includes(status)) ?? null;
}

function trialFact(trial: TrialRow | null, nowMs: number): string {
  if (!trial) return "Not started";
  if (trial.status === "blocked") return "Blocked";
  if (!isTrialLive(trial, nowMs)) return "Ended";
  const left = trialDaysLeft(trial, nowMs);
  return `${left} ${left === 1 ? "day" : "days"} left`;
}

export function vendorFacts({
  kits,
  subscriptions,
  eventPasses,
  trial,
  founderNumber,
  activity,
  nowMs,
}: {
  kits: VendorGrant["kits"];
  subscriptions: SubscriptionRow[];
  eventPasses: EventPassRow[];
  trial: TrialRow | null;
  founderNumber: number | null;
  activity: VendorActivityResult[];
  nowMs: number;
}): AdminKeyFact[] {
  const plans = subscriptions
    .filter((s) => subscriptionPhase(s, nowMs).kind !== "expired")
    .map((s) => planLabel(s.planSlug));
  const pass = eventPasses.find(
    (p) => p.status === "active" && Date.parse(p.endsAt) > nowMs,
  );
  const lastActive = activity
    .flatMap((r) =>
      r.ok && r.data.lastActivityAt ? [Date.parse(r.data.lastActivityAt)] : [],
    )
    .sort((a, b) => b - a)[0];
  return [
    {
      label: "Active kits",
      value: kits.filter((k) => k.status === "active").length,
    },
    { label: "Plan", value: plans.length ? plans.join(", ") : "Free" },
    {
      label: "Event pass",
      value: pass ? `Until ${formatDay(pass.endsAt)}` : "None",
    },
    { label: "Free trial", value: trialFact(trial, nowMs) },
    {
      label: "Founder",
      value: founderNumber === null ? "No" : formatFounderNumber(founderNumber),
    },
    {
      label: "Last activity",
      value: lastActive === undefined ? "-" : formatDay(lastActive),
    },
  ];
}

const ATTENTION_WORDS: Partial<Record<VendorActivityStatus, string>> = {
  attention: "needs attention",
  expiring: "is expiring",
  stuck: "is stuck",
};

function kitActivityAttention(r: VendorActivityResult): AdminAttentionItem[] {
  if (!r.ok) {
    return [
      {
        id: `unread-${r.slug}`,
        title: `Couldn't load ${kitName(r.slug)} activity`,
      },
    ];
  }
  const words =
    r.data.active && r.data.status ? ATTENTION_WORDS[r.data.status] : undefined;
  return words
    ? [{ id: `status-${r.slug}`, title: `${kitName(r.slug)} ${words}` }]
    : [];
}

export function vendorAttention({
  kits,
  activity,
  syncRows,
  trial,
  request,
}: {
  kits: VendorGrant["kits"];
  activity: VendorActivityResult[];
  syncRows: SyncRow[];
  trial: TrialRow | null;
  request: { id: string; kind: string; planSlug: string } | null;
}): AdminAttentionItem[] {
  const items: AdminAttentionItem[] = [];
  if (request) {
    items.push({
      id: `request-${request.id}`,
      title: `Open request: ${request.kind} to ${planLabel(request.planSlug)}`,
    });
  }
  items.push(...activity.flatMap(kitActivityAttention));
  for (const row of syncRows) {
    if (row.lastStatus !== "failed") continue;
    items.push({
      id: `sync-${row.kitSlug}`,
      title: `Plan push to ${kitName(row.kitSlug)} failed`,
      detail: syncFailureLabel(row),
    });
  }
  for (const k of kits) {
    if (k.status !== "needs_setup") continue;
    items.push({ id: `setup-${k.slug}`, title: `${k.name} needs setup` });
  }
  if (trial?.status === "blocked") {
    items.push({ id: "trial", title: "Free trial is blocked" });
  }
  return items;
}
