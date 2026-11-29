import type { HealthStatus } from "@/lib/health";
import { Badge } from "@merqo/ui/primitives";
const HEALTH: Record<
  HealthStatus,
  { label: string; variant: "success" | "gold" | "soft-destructive" }
> = {
  reporting: { label: "Reporting", variant: "success" },
  lagging: { label: "Lagging", variant: "gold" },
  down: { label: "Down", variant: "soft-destructive" },
};
export function ProductHealthBadge({ status }: { status: HealthStatus }) {
  const badge = HEALTH[status];
  return <Badge variant={badge.variant}>{badge.label}</Badge>;
}
