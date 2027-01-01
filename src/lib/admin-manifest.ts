import { defineAdmin, type AdminLegacyAction } from "@merqo/ui/admin";

/** What the hub adds to the staff portal: its own sections and actions. */
export const admin = defineAdmin({
  kit: "merqo",
  sections: [
    { id: "requests", label: "Requests", href: "/admin/requests" },
    { id: "products", label: "Products", href: "/admin/products" },
    { id: "print-jobs", label: "Print jobs", href: "/admin/print-jobs" },
    { id: "billing", label: "Billing", href: "/admin/billing" },
    { id: "plan-orders", label: "Plan orders", href: "/admin/plan-orders" },
    { id: "feedback", label: "Feedback", href: "/admin/feedback" },
    { id: "team", label: "Team", href: "/admin/team" },
  ],
  capabilities: {
    "merqo.support.resolve": {
      label: "Resolve support message",
      risk: "low",
    },
    "merqo.payment.record": {
      label: "Record payment",
      risk: "medium",
      strictAudit: true,
    },
    "merqo.payment.delete": { label: "Delete payment", risk: "severe" },
    "merqo.billing.set-opens-at": {
      label: "Set billing opening date",
      risk: "medium",
    },
    "merqo.billing.set-revenue-cap": {
      label: "Set revenue cap",
      risk: "high",
    },
    "merqo.team.add": { label: "Add team member", risk: "high" },
    "merqo.team.remove": { label: "Remove team member", risk: "high" },
    "merqo.subscription.grant": {
      label: "Grant subscription",
      risk: "medium",
      strictAudit: true,
    },
    "merqo.subscription.cancel": { label: "Cancel subscription", risk: "high" },
    "merqo.subscription.refund-end": {
      label: "Refund and end subscription",
      risk: "high",
    },
    "merqo.entitlements.repush": {
      label: "Re-push entitlements",
      risk: "medium",
    },
    "merqo.subscription.pause": { label: "Pause subscription", risk: "high" },
    "merqo.subscription.end-pause": { label: "End pause", risk: "medium" },
    "merqo.subscription.upgrade": {
      label: "Upgrade subscription",
      risk: "medium",
      strictAudit: true,
    },
    "merqo.subscription.schedule-change": {
      label: "Schedule plan change",
      risk: "medium",
      strictAudit: true,
    },
    "merqo.subscription.clear-schedule": {
      label: "Clear scheduled plan change",
      risk: "medium",
    },
    "merqo.event-pass.mint": {
      label: "Mint event pass",
      risk: "medium",
      strictAudit: true,
    },
    "merqo.event-pass.cancel": { label: "Cancel event pass", risk: "high" },
    "merqo.event-pass.settle": { label: "Settle event pass", risk: "high" },
    "merqo.subscription-request.decline": {
      label: "Decline plan request",
      risk: "medium",
    },
    "merqo.subscription-request.resolve": {
      label: "Resolve plan request",
      risk: "medium",
    },
    "merqo.plan-order.check": { label: "Check plan order", risk: "low" },
    "merqo.plan-order.confirm": {
      label: "Confirm plan order",
      risk: "medium",
      strictAudit: true,
    },
    "merqo.plan-order.retry-grant": {
      label: "Retry plan order grant",
      risk: "medium",
      strictAudit: true,
    },
    "merqo.plan-order.cancel": { label: "Cancel plan order", risk: "high" },
    "merqo.plan-order.reject": { label: "Reject plan order", risk: "high" },
    "merqo.plan-order.close-refunded": {
      label: "Close plan order as refunded",
      risk: "high",
    },
    "merqo.kit-access.grant": {
      label: "Grant kit access",
      risk: "medium",
      strictAudit: true,
    },
    "merqo.kit-access.revoke": { label: "Revoke kit access", risk: "high" },
    "merqo.trial.check-first-order": {
      label: "Check first order",
      risk: "low",
    },
    "merqo.trial.set-uen": {
      label: "Set trial PayNow/UEN",
      risk: "medium",
      strictAudit: true,
    },
    "merqo.trial.override": { label: "Override trial", risk: "high" },
  },
});

/**
 * Names the audit log holds that no capability covers: writes that record their
 * own rows, and retired names that historical rows still carry. Dropping one
 * hides it from the Activity filter.
 */
export const LEGACY_ACTIONS: AdminLegacyAction[] = [
  { name: "add_team_member", label: "Added team member" },
  { name: "cancel_event_pass", label: "Cancelled event pass" },
  { name: "cancel_plan_order", label: "Cancelled plan order" },
  { name: "cancel_subscription", label: "Cancelled subscription" },
  { name: "check_first_order", label: "Checked first order" },
  { name: "check_plan_order", label: "Checked plan order" },
  { name: "clear_scheduled_plan", label: "Cleared scheduled plan change" },
  {
    name: "close_plan_order_as_refunded",
    label: "Closed plan order as refunded",
  },
  { name: "confirm_plan_order", label: "Confirmed plan order" },
  { name: "decline_subscription_request", label: "Declined plan request" },
  { name: "delete_payment", label: "Deleted payment" },
  { name: "end_pause", label: "Ended pause" },
  { name: "grant_kit_access", label: "Granted kit access" },
  { name: "grant_subscription", label: "Granted subscription" },
  { name: "mint_event_pass", label: "Minted event pass" },
  { name: "override_trial", label: "Overrode trial" },
  { name: "pause_subscription", label: "Paused subscription" },
  { name: "record_payment", label: "Recorded payment" },
  { name: "refund_end_subscription", label: "Refunded and ended subscription" },
  { name: "remove_team_member", label: "Removed team member" },
  { name: "repush_entitlements", label: "Re-pushed entitlements" },
  { name: "resolve_subscription_request", label: "Resolved plan request" },
  { name: "resolve_support_message", label: "Resolved support message" },
  { name: "retry_plan_order_grant", label: "Retried plan order grant" },
  { name: "revoke_kit_access", label: "Revoked kit access" },
  { name: "schedule_plan_change", label: "Scheduled plan change" },
  { name: "set_billing_opens_at", label: "Set billing opening date" },
  { name: "set_revenue_cap", label: "Set revenue cap" },
  { name: "set_trial_uen", label: "Set trial PayNow/UEN" },
  { name: "settle_event_pass", label: "Settled event pass" },
  { name: "toggle_bundle_discount", label: "Toggled bundle discount" },
  { name: "upgrade_subscription", label: "Upgraded subscription" },
  { name: "view_vendor", label: "Viewed vendor" },
];

/**
 * Retired names that now mean a capability: the log shows and filters both under
 * the capability, so the filter does not offer the same thing twice.
 */
export const ACTION_ALIASES: Partial<Record<string, string>> = {
  resolve_support_message: "merqo.support.resolve",
  record_payment: "merqo.payment.record",
  delete_payment: "merqo.payment.delete",
  set_billing_opens_at: "merqo.billing.set-opens-at",
  set_revenue_cap: "merqo.billing.set-revenue-cap",
  add_team_member: "merqo.team.add",
  remove_team_member: "merqo.team.remove",
  grant_subscription: "merqo.subscription.grant",
  cancel_subscription: "merqo.subscription.cancel",
  refund_end_subscription: "merqo.subscription.refund-end",
  repush_entitlements: "merqo.entitlements.repush",
  pause_subscription: "merqo.subscription.pause",
  end_pause: "merqo.subscription.end-pause",
  upgrade_subscription: "merqo.subscription.upgrade",
  schedule_plan_change: "merqo.subscription.schedule-change",
  clear_scheduled_plan: "merqo.subscription.clear-schedule",
  mint_event_pass: "merqo.event-pass.mint",
  cancel_event_pass: "merqo.event-pass.cancel",
  settle_event_pass: "merqo.event-pass.settle",
  decline_subscription_request: "merqo.subscription-request.decline",
  resolve_subscription_request: "merqo.subscription-request.resolve",
  check_plan_order: "merqo.plan-order.check",
  confirm_plan_order: "merqo.plan-order.confirm",
  retry_plan_order_grant: "merqo.plan-order.retry-grant",
  cancel_plan_order: "merqo.plan-order.cancel",
  close_plan_order_as_refunded: "merqo.plan-order.close-refunded",
  grant_kit_access: "merqo.kit-access.grant",
  revoke_kit_access: "merqo.kit-access.revoke",
  check_first_order: "merqo.trial.check-first-order",
  set_trial_uen: "merqo.trial.set-uen",
  override_trial: "merqo.trial.override",
};

/** The retired names the Activity filter still offers on their own. */
export const FILTER_ACTIONS = LEGACY_ACTIONS.filter(
  ({ name }) => !ACTION_ALIASES[name],
);
