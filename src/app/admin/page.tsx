import Link from "next/link";
import { DollarSign, ShoppingCart, TrendingUp, Users } from "lucide-react";
import { requireMerqoTeam } from "@/lib/team";
import { listLiveProducts, listPushOnlyProducts } from "@/lib/products";
import { listVendorGrants } from "@/lib/admin";
import { listOpenSupportMessages } from "@/lib/support";
import { fetchProductMetrics } from "@/lib/metrics-client";
import { summarizeOverview } from "@/lib/overview";
import { classifyHealth, countHealth } from "@/lib/health";
import { onboardingFunnel } from "@/lib/funnel";
import { computeTrend, type Trend } from "@/lib/format";
import { getTenantHealth } from "@/lib/tenant-health";
import { cn } from "@merqo/ui/primitives";
import {
  ElevatedCard,
  EmptyState,
  PageHeader,
  StatCard,
  formatMoney,
} from "@merqo/ui";
import { TrendIndicator } from "@/components/dashboard/trend-indicator";
import { PagedList } from "./paged-list";
import { OnboardingFunnelView } from "./onboarding-funnel";
import { ProductTile } from "./product-tile";
import { StatusBanner } from "./status-banner";
import { SupportMessageRow } from "./support-message-row";

// Headline totals keep the display face the old local card used.
const STAT_VALUE_CLASS = "font-display tracking-tight";

function trendTrailing(trend: Trend) {
  return trend.pct === null ? undefined : (
    <span className="flex items-center gap-1 text-xs">
      <TrendIndicator trend={trend} className="font-medium" />
      <span className="text-muted-foreground">vs prior 7d</span>
    </span>
  );
}

export const revalidate = 0;

export const metadata = { title: "Overview" };

export default async function AdminOverviewPage() {
  await requireMerqoTeam();
  const [products, grants, openSupport] = await Promise.all([
    listLiveProducts(),
    listVendorGrants(),
    listOpenSupportMessages(),
  ]);
  // Push-only kits (PrintKit) get a card but stay out of the banner and totals so the counts match /admin/products.
  const pushOnly = await listPushOnlyProducts().catch(() => []);
  // Metrics run before tenant health: their fan-out of per-vendor kit calls would otherwise inflate durationMs past LAGGING_MS and flag healthy kits as lagging.
  const [results, pushOnlyResults] = await Promise.all([
    Promise.all(products.map((p) => fetchProductMetrics(p))),
    Promise.all(pushOnly.map((p) => fetchProductMetrics(p))),
  ]);
  const tenantHealth = await getTenantHealth(
    products,
    grants
      .map((g) => ({
        email: g.email,
        kits: g.kits.filter((k) => k.status === "active").map((k) => k.slug),
      }))
      .filter((v) => v.kits.length > 0),
  );
  const flaggedVendors = tenantHealth.filter(
    (r) => r.worst === "attention",
  ).length;
  const totals = summarizeOverview(results);

  // eslint-disable-next-line react-hooks/purity -- the wall clock is read once per request on purpose
  const now = Date.now();
  const health = results.map((r) => classifyHealth(r, now));
  const counts = countHealth(health);

  const links = grants.flatMap((g) => g.kits);
  const funnel = onboardingFunnel(links, totals.active_vendors);
  const waitlist = grants
    .flatMap((g) => g.kits.map((k) => ({ email: g.email, kit: k })))
    .filter((x) => x.kit.status === "waitlist");
  const attention =
    waitlist.length +
    totals.pending_upgrade_requests +
    openSupport.length +
    flaggedVendors;

  const allDown = products.length > 0 && totals.products_reporting === 0;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8">
      <PageHeader eyebrow="Admin" title="Overview">
        How every kit and vendor is doing right now.
      </PageHeader>

      <StatusBanner
        reporting={counts.reporting}
        lagging={counts.lagging}
        down={counts.down}
      />

      {attention > 0 && (
        <section className="mt-6 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Needs attention · {attention}
          </h2>
          {flaggedVendors > 0 && (
            <ElevatedCard className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-destructive/50 px-4 py-3 text-sm shadow-none">
              <p>
                {flaggedVendors} vendor{flaggedVendors === 1 ? "" : "s"} with
                incidents or stuck work
              </p>
              <Link
                href="/admin/products"
                className="font-medium text-primary hover:underline"
              >
                View health
              </Link>
            </ElevatedCard>
          )}
          <PagedList as="div" className="space-y-3" pageSize={5}>
            {waitlist.map((w) => (
              <ElevatedCard
                key={`${w.email}-${w.kit.slug}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-primary/50 px-4 py-3 text-sm shadow-none"
              >
                <div className="min-w-0">
                  <Link
                    href={`/admin/vendors/${encodeURIComponent(w.email)}`}
                    className="truncate font-medium hover:underline"
                  >
                    {w.email}
                  </Link>
                  <p className="font-mono text-xs text-muted-foreground">
                    waitlisted for {w.kit.slug}
                  </p>
                </div>
              </ElevatedCard>
            ))}
          </PagedList>
          <PagedList as="div" className="space-y-3" pageSize={5}>
            {openSupport.map((m) => (
              <SupportMessageRow key={m.id} message={m} />
            ))}
          </PagedList>
          {totals.pending_upgrade_requests > 0 && (
            <p className="text-sm text-muted-foreground">
              {totals.pending_upgrade_requests} upgrade request
              {totals.pending_upgrade_requests === 1 ? "" : "s"} across kits.
            </p>
          )}
        </section>
      )}

      {allDown ? (
        <EmptyState
          role="status"
          className="mt-6"
          title="Metrics unavailable, no product is reporting right now."
        />
      ) : (
        <section className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard
            label="Revenue (all)"
            value={formatMoney(totals.revenue_cents_all)}
            valueClassName={cn(STAT_VALUE_CLASS, "text-primary")}
            icon={<DollarSign />}
          />
          <StatCard
            label="GMV (30d)"
            value={formatMoney(totals.gmv_cents_30d)}
            valueClassName={STAT_VALUE_CLASS}
            icon={<TrendingUp />}
          />
          <StatCard
            label="Active vendors"
            value={String(totals.active_vendors)}
            valueClassName={STAT_VALUE_CLASS}
            icon={<Users />}
          />
          <StatCard
            label="Orders (7d)"
            value={String(totals.orders_7d)}
            valueClassName={STAT_VALUE_CLASS}
            icon={<ShoppingCart />}
            valueTrailing={trendTrailing(
              computeTrend(totals.orders_7d, totals.orders_prev_7d),
            )}
          />
        </section>
      )}

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <OnboardingFunnelView counts={funnel} />
      </div>

      <h2 className="mt-10 font-display text-lg font-bold tracking-tight">
        Products
      </h2>
      {products.length === 0 ? (
        <EmptyState
          size="compact"
          className="mt-4"
          title="No products yet. Kits show up here once they are added."
        />
      ) : (
        <section className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {products.map((p, i) => (
            <ProductTile
              key={p.slug}
              name={p.name}
              result={results[i]}
              now={now}
            />
          ))}
          {pushOnly.map((p, i) => (
            <ProductTile
              key={p.slug}
              name={p.name}
              result={pushOnlyResults[i]}
              now={now}
            />
          ))}
        </section>
      )}
    </main>
  );
}
