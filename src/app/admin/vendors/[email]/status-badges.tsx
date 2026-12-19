import { StatusBadge } from "@merqo/ui";

export type BadgeTone = "success" | "danger" | "warning" | "muted" | "gold";

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: "text-accent-foreground border-accent/35 bg-accent/40",
  danger: "text-destructive border-destructive/35 bg-destructive/12",
  warning: "text-primary border-primary/35 bg-primary/12",
  muted: "text-muted-foreground border-border bg-muted",
  gold: "text-secondary-foreground border-secondary/35 bg-secondary/40",
};

export const SYNC_BADGES = {
  ok: { tone: "success", label: "In sync" },
  failed: { tone: "danger", label: "Failed" },
  skipped: { tone: "muted", label: "Not configured" },
} as const;

export function statusTone(status: string): BadgeTone {
  return status === "active" ? "success" : "muted";
}

/** The one badge look for every status on the vendor page. */
export function StateBadge({
  tone,
  label,
}: {
  tone: BadgeTone;
  label: string;
}) {
  return (
    <StatusBadge
      status="badge"
      config={{ badge: { label, className: TONE_CLASSES[tone] } }}
    />
  );
}
