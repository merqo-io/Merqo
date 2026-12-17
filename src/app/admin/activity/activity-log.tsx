"use client";

import { AuditLogTable, EmptyState, type AuditLogEntry } from "@merqo/ui";

// Keep display-label callbacks in this client adapter; the server page passes
// only serializable audit entries.
const ACTION_LABELS: Record<string, string> = {
  grant_kit_access: "Granted kit access",
  revoke_kit_access: "Revoked kit access",
  add_team_member: "Added team member",
  remove_team_member: "Removed team member",
  // Retired action, kept so historical audit rows still read well.
  toggle_bundle_discount: "Toggled bundle discount",
  resolve_support_message: "Resolved support message",
  view_vendor: "Viewed vendor",
  grant_subscription: "Granted subscription",
  cancel_subscription: "Cancelled subscription",
  refund_end_subscription: "Refunded and ended subscription",
  mint_event_pass: "Minted event pass",
  cancel_event_pass: "Cancelled event pass",
  repush_entitlements: "Re-pushed entitlements",
  check_first_order: "Checked first order",
  set_trial_uen: "Set trial PayNow/UEN",
  override_trial: "Overrode trial",
  resolve_subscription_request: "Resolved plan request",
  decline_subscription_request: "Declined plan request",
  check_plan_order: "Checked plan order",
  cancel_plan_order: "Cancelled plan order",
};

function formatAction(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export function ActivityLog({ entries }: { entries: AuditLogEntry[] }) {
  return (
    <AuditLogTable
      entries={entries}
      formatAction={formatAction}
      emptyState={<EmptyState size="compact" title="No admin activity yet." />}
    />
  );
}
