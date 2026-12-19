"use client";

import { useState } from "react";
import { Checkbox, Label } from "@merqo/ui/primitives";
import {
  AuditLogTable,
  DataTablePager,
  EmptyState,
  useDataTablePage,
  type AuditLogEntry,
} from "@merqo/ui";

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
  confirm_plan_order: "Confirmed plan order",
  retry_plan_order_grant: "Retried plan order grant",
  cancel_plan_order: "Cancelled plan order",
};

function formatAction(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const text = action.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const PAGE_SIZE = 25;

export function ActivityLog({ entries }: { entries: AuditLogEntry[] }) {
  const [hideViews, setHideViews] = useState(false);
  const shown = hideViews
    ? entries.filter((e) => e.action !== "view_vendor")
    : entries;
  const { page, setPage, pageCount } = useDataTablePage(
    shown.length,
    PAGE_SIZE,
  );
  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <Checkbox
          id="hide-views"
          checked={hideViews}
          onCheckedChange={(v) => setHideViews(v === true)}
        />
        <Label htmlFor="hide-views">
          Hide &quot;Viewed vendor&quot; events
        </Label>
      </div>
      <AuditLogTable
        entries={shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
        formatAction={formatAction}
        emptyState={
          <EmptyState size="compact" title="No admin activity yet." />
        }
      />
      {pageCount > 1 && (
        <DataTablePager
          page={page}
          pageCount={pageCount}
          onPageChange={setPage}
        />
      )}
    </>
  );
}
