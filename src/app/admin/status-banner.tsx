import { AlertCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import { classifyOverviewHealth } from "@/lib/health";

const names = new Intl.ListFormat("en-GB");

function healthyText(reporting: number, notConnected: string[]) {
  const connected = notConnected.length > 0 ? "connected " : "";
  const summary =
    reporting === 1
      ? `1 ${connected}product reporting`
      : `All ${reporting} ${connected}products reporting`;
  if (notConnected.length === 0) return summary;
  const verb = notConnected.length === 1 ? "does" : "do";
  return `${summary}. ${names.format(notConnected)} ${verb} not send metrics.`;
}

function problemText({
  reporting,
  lagging,
  down,
  unavailable,
  pushOnlyLagging,
}: {
  reporting: number;
  lagging: number;
  down: number;
  unavailable: string[];
  pushOnlyLagging: string[];
}) {
  const counts = [`${reporting} reporting`];
  if (lagging > 0) counts.push(`${lagging} lagging`);
  if (down > 0) counts.push(`${down} down`);
  const sentences = [counts.join(" · ")];
  if (unavailable.length > 0)
    sentences.push(`Unavailable: ${names.format(unavailable)}`);
  if (pushOnlyLagging.length > 0)
    sentences.push(`Lagging: ${names.format(pushOnlyLagging)}`);
  return sentences.length > 1 ? `${sentences.join(". ")}.` : sentences.join();
}

/** Single-line, color-coded, icon-led status for the whole product
 *  ecosystem — replaces a plain-text caption so the overall picture is
 *  visible without reading numbers.
 *
 *  The counts cover live kits only, so any other kit with a card on the page is
 *  named here, or the line would contradict that card. */
export function StatusBanner({
  reporting,
  lagging,
  down,
  unavailable = [],
  pushOnlyLagging = [],
  notConnected = [],
}: {
  reporting: number;
  lagging: number;
  down: number;
  unavailable?: string[];
  pushOnlyLagging?: string[];
  notConnected?: string[];
}) {
  const status = classifyOverviewHealth(
    down + unavailable.length,
    lagging + pushOnlyLagging.length,
  );

  if (status === "ok") {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-primary/50 bg-card p-4">
        <CheckCircle2 className="size-5 shrink-0 text-primary" />
        <p className="min-w-0 text-sm font-medium wrap-anywhere text-primary">
          {healthyText(reporting, notConnected)}
        </p>
      </div>
    );
  }

  const text = problemText({
    reporting,
    lagging,
    down,
    unavailable,
    pushOnlyLagging,
  });

  if (status === "down") {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/[0.04] p-4">
        <AlertCircle className="size-5 shrink-0 text-destructive" />
        <p className="min-w-0 text-sm font-medium wrap-anywhere text-destructive">
          {text}
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-xl border border-gold/40 bg-gold/10 p-4">
      <AlertTriangle className="size-5 shrink-0 text-gold-text" />
      <p className="min-w-0 text-sm font-medium wrap-anywhere text-gold-text">
        {text}
      </p>
    </div>
  );
}
